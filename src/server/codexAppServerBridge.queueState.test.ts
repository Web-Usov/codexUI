import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { BackendQueueProcessor } from './codexAppServerBridge'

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
  const processor = new BackendQueueProcessor({ onNotification: () => () => undefined, rpc } as never)
  try {
    const tail = vi.spyOn(processor as unknown as { hasQueuedTurns: (id: string) => Promise<boolean> }, 'hasQueuedTurns')
      .mockRejectedValueOnce(new Error('Transient queue read failure'))
    const retry = vi.spyOn(processor, 'scheduleThreadQueueDrain').mockImplementation(() => {})
    const chat = ['first', 'second'].map(id => ({ id, text: id }))
    await writeFile(file, JSON.stringify({ 'thread-queue-state': { chat } }))
    await processor.processThreadQueue('chat')
    expect(rpc.mock.calls.filter(([method]) => method === 'turn/start')).toHaveLength(1)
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
