import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TechnicalTitles, parseGeneratedTitle, readTechnicalModels, saveTechnicalModel, type TechnicalWorker } from './technicalTasks'

const roots: string[] = []
afterEach(async () => { await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true }))) })
async function setup(options: { hang?: boolean; timeoutMs?: number } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'technical-titles-')); roots.push(home)
  const path = join(home, 'technical-models.json')
  let notify: (value: any) => void = () => {}
  const worker: TechnicalWorker = {
    rpc: vi.fn(async (method: string) => {
      if (method === 'model/list') return { data: [{ id: 'small', supportedReasoningEfforts: [{ reasoningEffort: 'high' }, { reasoningEffort: 'low' }] }] }
      if (method === 'thread/start') return { thread: { id: 'temporary' } }
      if (!options.hang) queueMicrotask(() => {
        notify({ method: 'item/completed', params: { threadId: 'unrelated', item: { type: 'agentMessage', text: '{"title":"Wrong chat"}' } } })
        notify({ method: 'item/completed', params: { threadId: 'temporary', item: { type: 'agentMessage', text: '{"title":"Исправление названий чатов"}' } } })
        notify({ method: 'turn/completed', params: { threadId: 'temporary', turn: { status: 'completed' } } })
      })
      return { turn: { id: 'title-turn' } }
    }),
    onNotification: vi.fn(listener => { notify = listener; return vi.fn() }), dispose: vi.fn(),
  }
  const apply = vi.fn(async () => {})
  const createWorker = vi.fn(() => worker)
  const service = new TechnicalTitles({ preferencesPath: () => path, createWorker, apply, timeoutMs: options.timeoutMs })
  const start = (id = 'chat') => service.observe('thread/start', { model: 'large' }, { thread: { id }, model: 'large', modelProvider: 'openai' })
  const turn = (id = 'chat', text = 'Слушай, давай исправим названия чатов') => service.observe('turn/start', { threadId: id, input: [{ type: 'text', text }] }, {})
  return { path, worker, apply, service, start, turn, createWorker, notify: (event: any) => notify(event) }
}

describe('technical model preferences', () => {
  it('persists independent providers without losing concurrent changes', async () => {
    const { path } = await setup()
    expect(await readTechnicalModels(path)).toEqual({ models: {} })
    await Promise.all([saveTechnicalModel(path, 'codex', 'small'), saveTechnicalModel(path, 'custom', 'local')])
    expect(await readTechnicalModels(path)).toEqual({ models: { codex: 'small', custom: 'local' } })
  })
})
describe('automatic semantic titles', () => {
  it('uses the selected small model once in an ephemeral thread and leaves the input unchanged', async () => {
    const s = await setup(); await saveTechnicalModel(s.path, 'codex', 'small')
    s.start(); s.turn(); s.turn(); await s.service.idle()
    expect(s.createWorker).toHaveBeenCalledTimes(1)
    expect(s.worker.rpc).toHaveBeenNthCalledWith(2, 'thread/start', expect.objectContaining({ model: 'small', ephemeral: true, sandbox: 'read-only' }))
    expect(s.worker.rpc).toHaveBeenNthCalledWith(3, 'turn/start', expect.objectContaining({ effort: 'low', input: [{ type: 'text', text: JSON.stringify({ message: 'Слушай, давай исправим названия чатов' }) }] }))
    expect(s.apply).toHaveBeenCalledWith('chat', 'Исправление названий чатов')
    expect(s.worker.dispose).toHaveBeenCalledOnce()
  })
  it('uses the chat model by default and skips resumed threads and empty attachments', async () => {
    const s = await setup(); s.turn('existing'); s.start('empty'); s.turn('empty', ''); s.start(); s.turn()
    await s.service.idle()
    expect(s.createWorker).toHaveBeenCalledOnce()
    expect(s.worker.rpc).toHaveBeenCalledWith('thread/start', expect.objectContaining({ model: 'large' }))
  })
  it('strips attachment metadata from the title context', async () => {
    const s = await setup(); s.start(); s.turn('chat', '# Files mentioned by the user:\n/private/a\n\n## My request for Codex:\n\nExplain the diagram')
    await s.service.idle()
    expect(JSON.stringify(vi.mocked(s.worker.rpc).mock.calls)).not.toContain('/private/a')
    expect(JSON.stringify(vi.mocked(s.worker.rpc).mock.calls)).toContain('Explain the diagram')
  })
  it('preserves a manual rename while generation is in flight', async () => {
    const s = await setup({ hang: true }); s.start(); s.turn()
    await vi.waitFor(() => expect(s.worker.rpc).toHaveBeenCalledTimes(3))
    s.service.observe('thread/name/set', { threadId: 'chat', name: 'My title' }, null)
    s.notify({ method: 'item/completed', params: { threadId: 'temporary', item: { type: 'agentMessage', text: '{"title":"Too late"}' } } })
    s.notify({ method: 'turn/completed', params: { threadId: 'temporary', turn: { status: 'completed' } } })
    await s.service.idle(); expect(s.apply).not.toHaveBeenCalled()
  })
  it('times out, disposes the worker and keeps the initial title', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const s = await setup({ hang: true, timeoutMs: 20 }); s.start(); s.turn(); await s.service.idle()
    expect(s.worker.dispose).toHaveBeenCalledOnce(); expect(s.apply).not.toHaveBeenCalled(); warn.mockRestore()
  })
  it('bounds fanout and cancels queued jobs on shutdown', async () => {
    const s = await setup({ hang: true, timeoutMs: 20 })
    for (let i = 0; i < 30; i++) { s.start(String(i)); s.turn(String(i)) }
    s.service.dispose(); await s.service.idle(); expect(s.createWorker).not.toHaveBeenCalled()
  })
  it('rejects invalid and overlong model output', () => {
    expect(parseGeneratedTitle('plain text')).toBe('')
    expect(parseGeneratedTitle('{"title":42}')).toBe('')
    expect(parseGeneratedTitle(JSON.stringify({ title: 'a'.repeat(101) }))).toBe('')
    expect(parseGeneratedTitle('{"title":"  Short \\n title  "}')).toBe('Short title')
  })
})
