import { readFile, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { TelegramThreadBridge } from './telegramThreadBridge'

type Button = { text: string; callback_data: string }
type Menu = { text: string; reply_markup: { inline_keyboard: Button[][] }; message_id?: number }

function setup() {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
  vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', '42,43')
  vi.stubEnv('TELEGRAM_DEFAULT_CWD', '/default')
  const rpc = vi.fn(async (method: string, _params: unknown): Promise<unknown> => {
    if (method === 'thread/list') return { data: [
      { id: 'other', name: 'Other', cwd: '/project' },
      { id: 'saved', name: 'My thread', cwd: '/home/example' },
    ] }
    if (method === 'thread/start') return { thread: { id: 'created' } }
    return {}
  })
  let receive!: (updates: unknown[]) => void
  let processed: (() => void) | undefined
  const send = vi.fn((_menu: Menu) => {})
  const edit = vi.fn((_menu: Menu) => {})
  const answer = vi.fn((_text: string) => {})
  const getFile = vi.fn()
  const transcribeVoice = vi.fn(async () => 'Тест 42')
  let lastId = 100
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/getUpdates')) return new Promise<Response>(resolve => {
      receive = updates => resolve(Response.json({ ok: true, result: updates }))
      processed?.()
      processed = undefined
    })
    if (url.endsWith('/files/test')) return new Response('fixture file')
    const body = JSON.parse(String(init.body))
    if (url.endsWith('/getFile')) {
      getFile(body.file_id)
      return Response.json({ ok: true, result: { file_path: 'files/test' } })
    }
    if (url.endsWith('/sendMessage')) {
      send(body)
      return Response.json({ ok: true, result: { message_id: ++lastId } })
    }
    if (url.endsWith('/editMessageText')) edit(body)
    if (url.endsWith('/answerCallbackQuery')) answer(body.text)
    return Response.json({ ok: true })
  })
  const bridge = new TelegramThreadBridge({ rpc, onNotification: () => () => {} }, { transcribeVoice })
  bridge.start()
  const flush = async (update: unknown) => {
    // Wait for the next poll, including any asynchronous attachment writes.
    const done = new Promise<void>(resolve => { processed = resolve })
    receive([update])
    if (bridge.getStatus().active) await done
    else await new Promise(resolve => setImmediate(resolve))
  }
  const message = (content: object, sender = 42, lang = 'ru') => flush({
    message: { from: { id: sender, language_code: lang }, chat: { id: 77 }, message_id: 7, ...content },
  })
  const click = (data: string, sender = 42, id = 101, chatId = 77) => flush({
    callback_query: { id: 'cb', data, from: { id: sender, language_code: 'ru' }, message: { message_id: id, chat: { id: chatId } } },
  })
  const buttons = (menu = send.mock.calls[0][0]) => menu.reply_markup.inline_keyboard.flat()
  return { bridge, message, click, send, edit, answer, rpc, buttons, getFile, transcribeVoice }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('waits for explicit confirmation before creating a thread, then sends the first prompt once', async () => {
  const s = setup()
  await s.message({ text: 'Синий 42' })
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.bridge.getStatus().mappedChats).toBe(0)
  expect(s.send.mock.calls[0][0].text).toContain('/default')
  const buttons = s.buttons()
  expect(buttons.map(b => b.text)).toEqual(['Создать новый чат', 'Выбрать существующий', 'Отмена'])
  const create = buttons[0].callback_data
  await s.click(create)
  await s.click(create)
  await s.message({ text: 'Ещё' })
  expect(s.rpc.mock.calls).toEqual([
    ['thread/start', { cwd: '/default' }],
    ['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Синий 42' }] }],
    ['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Ещё' }] }],
  ])
  expect(s.answer).toHaveBeenCalledTimes(2)
})

it('lists recent threads only on request and submits to the selected thread without creating one', async () => {
  const s = setup()
  await s.message({ text: 'Первая строка\nВторая' })
  const list = s.buttons()[1].callback_data
  await s.click(list)
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list'])
  const menu = s.buttons(s.edit.mock.calls[0][0])
  const select = menu.find(b => b.text === 'example/My thread')!.callback_data
  expect(select).not.toContain('saved')
  await s.click(select)
  await s.click(select)
  expect(s.rpc.mock.calls.slice(1)).toEqual([
    ['turn/start', { threadId: 'saved', input: [{ type: 'text', text: 'Первая строка\nВторая' }] }],
  ])
  expect(s.bridge.getStatus().mappedChats).toBe(1)
})

it('requires the same author, chat, bot message and a displayed option', async () => {
  const s = setup()
  await s.message({ text: 'Private' })
  const create = s.buttons()[0].callback_data
  await s.click(create, 43)
  await s.click(create, 42, 102)
  await s.click(create, 42, 101, 78)
  await s.click(create, 50)
  await s.click(create.replace(/new$/, '0'))
  await s.click('thread:old')
  await s.message({ text: '/newthread' })
  await s.message({ text: '/thread unrelated' })
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.bridge.getStatus().mappedChats).toBe(0)
  await s.click(create)
  expect(s.rpc).toHaveBeenCalledTimes(2)
})

it('allows cancelling, keeps later prompts separate and rejects old buttons', async () => {
  const s = setup()
  await s.message({ text: 'First' }, 42, 'en-US')
  expect(s.buttons()[0].text).toBe('Create a new thread')
  const [create, , cancel] = s.buttons()
  await s.click(cancel.callback_data)
  expect(s.edit.mock.calls[0][0].reply_markup.inline_keyboard).toEqual([])
  await s.message({ text: 'Replacement' })
  await s.click(create.callback_data, 42, 102)
  expect(s.rpc).not.toHaveBeenCalled()
  await s.message({ text: 'Do not overwrite' })
  expect(s.send.mock.calls.at(-1)?.[0].text).toContain('не отправлено')
  await s.click(s.buttons(s.send.mock.calls[1][0])[0].callback_data, 42, 102)
  expect(s.rpc.mock.calls[1][1]).toEqual({ threadId: 'created', input: [{ type: 'text', text: 'Replacement' }] })
})

it.each(['timeout', 'revoked', 'changed bot', 'rebound', 'stopped'])('rejects invalidated menus after %s', async mode => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const s = setup()
  await s.message({ voice: { file_id: 'note' } })
  const create = s.buttons()[0].callback_data
  if (mode === 'timeout') vi.advanceTimersByTime(600001)
  if (mode === 'revoked') {
    s.bridge.configureAllowedUserIds([43])
    s.bridge.configureAllowedUserIds([42])
  }
  if (mode === 'changed bot') s.bridge.configureToken('changed')
  if (mode === 'rebound') s.bridge.connectThread('different', 77)
  if (mode === 'stopped') s.bridge.stop()
  await s.click(create)
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.getFile).not.toHaveBeenCalled()
  expect(s.transcribeVoice).not.toHaveBeenCalled()
})

it('defers voice download and dictation until a selection and does both only once', async () => {
  const s = setup()
  await s.message({ voice: { file_id: 'note' }, caption: 'Caption' })
  await s.message({ text: '/threads' })
  expect(s.getFile).not.toHaveBeenCalled()
  const dest = s.buttons(s.edit.mock.calls[0][0])[1].callback_data
  await s.click(dest)
  await s.click(dest)
  expect(s.getFile.mock.calls).toEqual([['note']])
  expect(s.transcribeVoice).toHaveBeenCalledOnce()
  expect(s.rpc.mock.calls[1]).toEqual(['turn/start', {
    threadId: 'saved', input: [{ type: 'text', text: 'Caption\n\nТест 42' }],
  }])
})

it('never creates an empty new thread for a rejected file or downloads it before choosing', async () => {
  const s = setup()
  await s.message({ document: { file_id: 'doc', file_size: 21_000_000 } })
  expect(s.send).toHaveBeenCalledOnce()
  await s.click(s.buttons()[0].callback_data)
  expect(s.send.mock.calls[1][0].text).toContain('20 МБ')
  expect(s.getFile).not.toHaveBeenCalled()
  expect(s.rpc).not.toHaveBeenCalled()
})

it.each([true, false])('delivers the original upload on selection (photo=%s)', async photo => {
  const s = setup()
  await s.message(photo ? { photo: [{ file_id: 'photo' }] } : {
    document: { file_id: 'file', file_name: 'test.txt' }, caption: '/newthread',
  })
  expect(s.getFile).not.toHaveBeenCalled()
  await s.click(s.buttons()[1].callback_data)
  expect(s.getFile).not.toHaveBeenCalled()
  await s.click(s.buttons(s.edit.mock.calls[0][0])[1].callback_data)
  expect(s.getFile.mock.calls).toEqual([[photo ? 'photo' : 'file']])
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list', 'turn/start'])
  const params = s.rpc.mock.calls[1][1] as { threadId: string; input: { text?: string }[]; attachments: { path: string }[] }
  const path = params.attachments[0].path
  try {
    expect(await readFile(path, 'utf8')).toBe('fixture file')
    expect(params.threadId).toBe('saved')
    expect(params.input[0].text?.split('## My request for Codex:\n\n')[1]).toBe(photo ? '\n' : '/newthread\n')
    expect(params.input[1]).toEqual(photo ? { type: 'localImage', path } : undefined)
  } finally {
    await rm(dirname(path), { recursive: true })
  }
})

it('does not deliver to either thread when a rebind races with thread creation', async () => {
  const s = setup()
  await s.message({ text: 'Do not redirect' })
  s.rpc.mockImplementationOnce(async () => {
    s.bridge.connectThread('different', 77)
    return { thread: { id: 'created' } }
  })
  await s.click(s.buttons()[0].callback_data)
  expect(s.rpc).toHaveBeenCalledOnce()
  await s.message({ text: 'Next' })
  expect(s.rpc.mock.calls[1][1]).toEqual({ threadId: 'different', input: [{ type: 'text', text: 'Next' }] })
})

it('allows retrying a failed list, with an explicit choice even if the list is empty', async () => {
  const s = setup()
  s.rpc.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: [] })
  await s.message({ text: 'Please help' })
  const [create, list] = s.buttons()
  await s.click(list.callback_data)
  expect(s.send.mock.calls[1][0].text).toContain('Попробуйте')
  await s.click(list.callback_data)
  expect(s.buttons(s.edit.mock.calls[0][0]).map(b => b.text)).toEqual(['Создать новый чат', 'Отмена'])
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list', 'thread/list'])
  await s.click(create.callback_data)
  expect(s.rpc.mock.calls.at(-1)?.[0]).toBe('turn/start')
})

it('does not retry a timed out send on a repeated button tap', async () => {
  const s = setup()
  await s.message({ text: 'One try' })
  await s.click(s.buttons()[1].callback_data)
  const target = s.buttons(s.edit.mock.calls[0][0])[0].callback_data
  s.rpc.mockRejectedValueOnce(new Error('timeout'))
  await s.click(target)
  await s.click(target)
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list', 'turn/start'])
  expect(s.edit.mock.calls.at(-1)?.[0].text).toContain('Не удалось подтвердить')
})
