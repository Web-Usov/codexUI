import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { BackendQueueProcessor, createCodexBridgeMiddleware } from './codexAppServerBridge'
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
  const bridge = createCodexBridgeMiddleware()
  const server = createServer((req, res) => void bridge(req, res, () => res.end()))
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/codex-api/telegram/'
    const read = async () => (await (await fetch(url + 'config')).json()).data
    expect((await read()).sendProgress).toBe(false)
    await vi.waitFor(() => expect(progress).toHaveBeenCalledWith(false))
    for (const value of [true, false, 'true']) {
      const result = await fetch(url + 'configure-bot', {
        method: 'POST',
        body: JSON.stringify({ ...config, sendProgress: value }),
      })
      expect(result.ok).toBe(true)
      const expected = { ...config, sendProgress: value === true }
      expect(await read()).toEqual(expected)
      expect(progress).toHaveBeenLastCalledWith(expected.sendProgress)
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
