import { readFile, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadTelegramFile, selectTelegramFile, TelegramFileTooLarge } from './telegramMedia'
import { TelegramThreadBridge } from './telegramThreadBridge'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const file = { file_id: 'doc', file_name: '../../отчёт\n1.txt' }

it('bounds Telegram downloads and rejects unsafe paths before fetching', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const get = vi.fn(async () => ({ file_path: '../test' }))
  await expect(downloadTelegramFile({ ...file, file_size: 21_000_000 }, 'fixture', get)).rejects.toThrow(TelegramFileTooLarge)
  expect(get).not.toHaveBeenCalled()
  await expect(downloadTelegramFile(file, 'fixture', get)).rejects.toThrow('Invalid Telegram')
  expect(request).not.toHaveBeenCalled()
  const data = new Uint8Array(1024 * 1024)
  request.mockResolvedValue(new Response(new ReadableStream({ pull(c) { c.enqueue(data) } })))
  await expect(downloadTelegramFile(file, 'fixture', async () => ({ file_path: 'docs/ok' }))).rejects.toThrow(TelegramFileTooLarge)
})

async function receive(message: object, sender = 42, transcribeVoice?: (data: Buffer, mime?: string) => Promise<string>) {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
  vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', '42')
  const rpc = vi.fn().mockResolvedValue({})
  const sent: string[] = []
  let polls = 0
  const getFile = vi.fn()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/getUpdates')) {
      if (++polls > 1) return new Promise(() => {})
      return Response.json({ ok: true, result: [
        { update_id: 1, message: { ...message, chat: { id: 77 }, from: { id: sender } } },
      ] })
    }
    if (url.endsWith('/getFile')) {
      getFile(JSON.parse(String(init.body)).file_id)
      return Response.json({ ok: true, result: { file_path: 'files/name.bin' } })
    }
    if (url.endsWith('/files/name.bin')) return new Response('fixture file')
    if (url.endsWith('/sendMessage')) sent.push(JSON.parse(String(init.body)).text)
    return Response.json({ ok: true })
  })
  const bridge = new TelegramThreadBridge({ rpc, onNotification: () => () => {} }, { transcribeVoice })
  bridge.connectThread('one', 77)
  try {
    await vi.waitFor(() => expect(polls).toBe(2))
    return { rpc, sent, getFile }
  } finally {
    bridge.stop()
  }
}

it('does not fetch files for unauthorized senders', async () => {
  const { getFile, rpc } = await receive({ document: file }, 43)
  expect(getFile).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
})

it.each([
  { photo: false, caption: '/newthread' },
  { photo: true, caption: '/newthread' },
  { photo: false, caption: undefined },
  { photo: true, caption: undefined },
  { photo: false, caption: '  \n ' },
  { photo: true, caption: '  Test 42  ' },
])('stores a private attachment with only the supplied caption (photo=$photo, caption=$caption)', async ({ photo, caption }) => {
  const message = photo ? { photo: [{ file_id: 'thumb' }, { file_id: 'full' }] } : { document: file }
  const { rpc, getFile } = await receive({ ...message, caption })
  expect(getFile).toHaveBeenCalledWith(selectTelegramFile(message)!.file_id)
  expect(getFile).toHaveBeenCalledWith(photo ? 'full' : 'doc')
  expect(rpc).toHaveBeenCalledTimes(1)
  const [method, params] = rpc.mock.calls[0]
  const [{ path, label }] = params.attachments
  try {
    expect(method).toBe('turn/start')
    expect(params.threadId).toBe('one')
    expect(label).toBe(photo ? 'photo.jpg' : 'отчёт_1.txt')
    expect(params.input[0]).toEqual({
      type: 'text',
      text: `# Files mentioned by the user:\n\n## ${label}: ${path}\n\n## My request for Codex:\n\n${caption?.trim() ?? ''}\n`,
    })
    expect(params.input).toHaveLength(photo ? 2 : 1)
    expect(params.input[1]).toEqual(photo ? { type: 'localImage', path } : undefined)
    expect(await readFile(path, 'utf8')).toBe('fixture file')
    expect((await stat(path)).mode & 0o777).toBe(0o600)
  } finally {
    await rm(dirname(path), { recursive: true })
  }
})

it('passes voice notes to dictation once, treating transcribed commands as user text', async () => {
  const transcribe = vi.fn().mockResolvedValue(' /newthread ')
  const { rpc } = await receive({ voice: { file_id: 'voice', mime_type: 'audio/ogg' } }, 42, transcribe)
  expect(transcribe.mock.calls).toEqual([[Buffer.from('fixture file'), 'audio/ogg']])
  expect(rpc.mock.calls).toEqual([['turn/start', { threadId: 'one', input: [{ type: 'text', text: '/newthread' }] }]])
})

it.each(['empty', 'error'])('does not send an empty turn or expose dictation diagnostics (%s)', async mode => {
  const { sent, rpc } = await receive({ voice: file }, 42, async () => {
    if (mode === 'error') throw new Error('private data')
    return ' '
  })
  expect(sent.at(-1)).toContain('Не удалось распознать')
  expect(sent.join('')).not.toContain('private data')
  expect(rpc).not.toHaveBeenCalled()
})
