import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { BackendQueueProcessor, createCodexBridgeMiddleware, createTelegramThreadBridge, mirrorWebTurn } from './codexAppServerBridge'
import { TelegramThreadBridge } from './telegramThreadBridge'

it('loads legacy Telegram settings as final-only and persists explicit progress opt-in without dropping chat IDs', async () => {
  const home = await mkdtemp(join(tmpdir(), 'telegram-config-'))
  vi.stubEnv('CODEX_HOME', home)
  const file = join(home, 'telegram-bridge.json')
  const config = { botToken: 'fixture', allowedUserIds: [42] }
  await writeFile(file, JSON.stringify({ ...config, chatIds: [77] }))
  vi.spyOn(BackendQueueProcessor.prototype, 'scheduleAllQueuedThreads').mockResolvedValue()
  vi.spyOn(TelegramThreadBridge.prototype, 'configureToken').mockImplementation(() => {})
  vi.spyOn(TelegramThreadBridge.prototype, 'start').mockImplementation(() => {})
  const progress = vi.spyOn(TelegramThreadBridge.prototype, 'configureProgress')
  const voice = vi.spyOn(TelegramThreadBridge.prototype, 'configureVoice')
  const bridge = createCodexBridgeMiddleware()
  const server = createServer((req, res) => void bridge(req, res, () => res.end()))
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/codex-api/telegram/'
    const read = async () => (await (await fetch(url + 'config')).json() as { data: Record<string, unknown> }).data
    expect(await read()).toEqual({ ...config, sendProgress: false, sendVoice: false })
    await vi.waitFor(() => expect(progress).toHaveBeenCalledWith(false))
    for (const [value, sendVoice] of [[true, false], [false, true], [true, true], ['true', 'true']]) {
      const result = await fetch(url + 'configure-bot', {
        method: 'POST',
        body: JSON.stringify({ ...config, sendProgress: value, sendVoice }),
      })
      expect(result.ok).toBe(true)
      const expected = { ...config, sendProgress: value === true, sendVoice: sendVoice === true }
      expect(await read()).toEqual(expected)
      expect(progress).toHaveBeenLastCalledWith(expected.sendProgress)
      expect(voice).toHaveBeenLastCalledWith(expected.sendVoice)
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ ...expected, chatIds: [77] })
    }
  } finally {
    server.close()
    bridge.dispose()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})

it.each(['loaded', 'unloaded', 'missing', 'timeout', 'retry failed'])(
  'forwards a Telegram prompt after history selection (%s)',
  async (state) => {
    const home = await mkdtemp(join(tmpdir(), 'telegram-resume-'))
    vi.stubEnv('CODEX_HOME', home)
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
    vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', '42')
    await writeFile(join(home, 'telegram-bridge.json'), JSON.stringify({ chatIds: [77] }))
    const sent: string[] = []
    let polls = 0
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.endsWith('/getUpdates')) {
        if (++polls > 1) return new Promise(() => {})
        return Response.json({ ok: true, result: [
          { update_id: 1, callback_query: {
            id: 'selection', from: { id: 42 }, message: { chat: { id: 77 } }, data: 'thread:saved',
          } },
          { update_id: 2, message: { from: { id: 42 }, chat: { id: 77 }, text: 'Проверь' } },
        ] })
      }
      if (url.endsWith('/sendRichMessage')) sent.push(JSON.parse(String(init.body)).rich_message.html)
      if (url.endsWith('/sendMessage')) sent.push(JSON.parse(String(init.body)).text)
      return Response.json({ ok: true })
    })
    let loaded = state === 'loaded'
    const rpc = vi.fn(async (method: string, _params: unknown) => {
      if (method === 'thread/read') {
        return { thread: { turns: [{ items: [{ type: 'agentMessage', text: 'Earlier answer' }] }] } }
      }
      if (method === 'thread/resume') {
        if (state === 'missing') throw new Error('no rollout found for thread id saved')
        loaded = state !== 'retry failed'
        return { thread: { id: 'saved' } }
      }
      if (method !== 'turn/start') throw new Error('Unexpected RPC')
      if (state === 'timeout') throw new Error('timeout')
      if (!loaded) throw new Error('thread not found: saved')
      return { turn: { id: 'new-turn' } }
    })
    const bridge = createTelegramThreadBridge({ rpc, onNotification: () => () => {} })
    try {
      bridge.start()
      await vi.waitFor(() => expect(polls).toBe(2))
      const start = ['turn/start', { threadId: 'saved', input: [{ type: 'text', text: 'Проверь' }] }]
      const calls: unknown[][] = [['thread/read', { threadId: 'saved', includeTurns: true }], start]
      if (state !== 'loaded' && state !== 'timeout') {
        calls.push(['thread/resume', { threadId: 'saved' }])
        if (state !== 'missing') calls.push(start)
      }
      expect(rpc.mock.calls).toEqual(calls)
      expect(sent[1]).toContain('Earlier answer')
      const failed = state !== 'loaded' && state !== 'unloaded'
      expect(sent.filter(text => text.startsWith('Forward failed:'))).toHaveLength(failed ? 1 : 0)
    } finally {
      bridge.stop()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  },
)

it('mirrors only user text without generated attachment paths, image URLs or skill arguments', () => {
  const bridge = { forwardWebMessage: vi.fn() }
  const input = [
    { type: 'text', text: '# Files mentioned by the user:\n\n## a.txt: /tmp/a.txt\n\n## My request for Codex:\n\nПроверь\n' },
    { type: 'image', url: 'data:fixture' },
    { type: 'skill', path: 'example' },
  ]
  mirrorWebTurn(bridge, { threadId: 'one', input, attachments: [{}] })
  mirrorWebTurn(bridge, { threadId: 'one', input: input.slice(1) })
  expect(bridge.forwardWebMessage.mock.calls).toEqual([['one', 'Проверь']])
})
