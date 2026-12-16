import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { BackendQueueProcessor, createCodexBridgeMiddleware } from './codexAppServerBridge'

it('does not replace unreadable global state while checking for a queued turn', async () => {
  const home = await mkdtemp(join(tmpdir(), 'codex-queue-test-'))
  vi.stubEnv('CODEX_HOME', home)
  const file = join(home, '.codex-global-state.json')
  const broken = '{"thread-queue-state":'
  const processor = new BackendQueueProcessor({
    onNotification: () => () => undefined,
    rpc: vi.fn().mockResolvedValue({ thread: { turns: [] } }),
  } as never)
  try {
    await writeFile(file, broken)
    await processor.processThreadQueue('chat')
    expect(await readFile(file, 'utf8')).toBe(broken)
  } finally {
    processor.dispose()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})

it.each([true, false])('only restores a turn when turn/start fails (accepted = %s)', async (accepted) => {
  const home = await mkdtemp(join(tmpdir(), 'codex-queue-test-'))
  vi.stubEnv('CODEX_HOME', home)
  const file = join(home, '.codex-global-state.json')
  const rpc = vi.fn(async (method: string) => {
    if (method === 'thread/read') return { thread: { turns: [] } }
    if (method === 'config/read') return { config: { model: 'test-model' } }
    if (method === 'turn/start' && !accepted) throw new Error('Rejected')
    return {}
  })
  const telegram = { forwardWebMessage: vi.fn() }
  const processor = new BackendQueueProcessor({ onNotification: () => () => undefined, rpc } as never, telegram)
  try {
    const tail = vi.spyOn(processor as unknown as { hasQueuedTurns: (id: string) => Promise<boolean> }, 'hasQueuedTurns')
      .mockRejectedValueOnce(new Error('Transient queue read failure'))
    const retry = vi.spyOn(processor, 'scheduleThreadQueueDrain').mockImplementation(() => {})
    const chat = ['first', 'second'].map(id => ({ id, text: id }))
    await writeFile(file, JSON.stringify({ 'thread-queue-state': { chat } }))
    await processor.processThreadQueue('chat')
    expect(rpc.mock.calls.filter(([method]) => method === 'turn/start')).toHaveLength(1)
    expect(telegram.forwardWebMessage.mock.calls).toEqual(accepted ? [['chat', 'first']] : [])
    expect(tail).toHaveBeenCalledTimes(accepted ? 1 : 0)
    expect(retry).toHaveBeenCalledWith('chat')
    const messages = JSON.parse(await readFile(file, 'utf8'))['thread-queue-state'].chat
    expect(messages.map((row: { id: string }) => row.id)).toEqual(accepted ? ['second'] : ['first', 'second'])
  } finally {
    processor.dispose()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})

it('accepts one of two concurrent replacements and rejects a stale or missing revision', async () => {
  const home = await mkdtemp(join(tmpdir(), 'codex-queue-cas-'))
  vi.stubEnv('CODEX_HOME', home)
  const file = join(home, '.codex-global-state.json')
  const schedule = vi.spyOn(BackendQueueProcessor.prototype, 'scheduleAllQueuedThreads').mockResolvedValue()
  const bridge = createCodexBridgeMiddleware()
  const server = createServer((req, res) => void bridge(req, res, () => res.end()))
  try {
    await writeFile(file, JSON.stringify({ 'thread-queue-state': { chat: [{ id: 'existing' }] }, other: 42 }))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/codex-api/thread-queue-state'
    const initial = await fetch(url)
    const revision = initial.headers.get('etag')!
    expect(revision).toBeTruthy()
    const put = (id: string, match?: string) => fetch(url, {
      method: 'PUT', headers: match ? { 'If-Match': match } : {},
      body: JSON.stringify({ chat: [{ id }] }),
    })
    expect((await put('legacy')).status).toBe(428)
    const replies = await Promise.all(['a', 'b'].map(id => put(id, revision)))
    expect(replies.map(r => r.status).sort()).toEqual([200, 412])
    const winner = replies.findIndex(r => r.ok)
    const current = await fetch(url)
    expect(current.headers.get('etag')).toBe(replies[winner].headers.get('etag'))
    expect((await current.json()).data.chat[0].id).toBe(['a', 'b'][winner])
    expect(JSON.parse(await readFile(file, 'utf8')).other).toBe(42)
  } finally {
    server.close()
    bridge.dispose()
    schedule.mockRestore()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})
