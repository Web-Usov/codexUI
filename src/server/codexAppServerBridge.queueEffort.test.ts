import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { BackendQueueProcessor } from './codexAppServerBridge'

it('drains a persisted extended effort without fetching unrelated model defaults', async () => {
  const home = await mkdtemp(join(tmpdir(), 'codex-queue-effort-'))
  vi.stubEnv('CODEX_HOME', home)
  const rpc = vi.fn(async () => ({ thread: { turns: [] } }))
  const model = 'gpt-6.3-astra'
  const processor = new BackendQueueProcessor({ onNotification: () => () => {}, rpc } as never)
  try {
    await writeFile(join(home, '.codex-global-state.json'), JSON.stringify({
      'thread-queue-state': { abc: [{ id: 'test', text: 'plan', model, effort: 'persistent', collaborationMode: 'plan' }] },
    }))
    await processor.processThreadQueue('abc')
    expect(rpc).toHaveBeenCalledTimes(3)
    expect(rpc).toHaveBeenLastCalledWith('turn/start', expect.objectContaining({
      model, effort: 'persistent',
      collaborationMode: { mode: 'plan', settings: { model, reasoning_effort: 'persistent', developer_instructions: null } },
    }))
  } finally {
    processor.dispose()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})
