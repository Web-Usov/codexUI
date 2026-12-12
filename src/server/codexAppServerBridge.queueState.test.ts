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
