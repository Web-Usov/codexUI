import { randomInt } from 'node:crypto'

type Question = { title: string; options: string[] }
export type AsyncRequest = {
  id: number
  method: 'codexui/asyncQuestions'
  receivedAtIso: string
  params: { threadId: string; turnId: string; itemId: string; questions: Question[] }
}
type Event = { method: string; params: unknown }

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

// Async questions are completed agent messages, not JSON-RPC requests.
// Expose them to the existing pending-request stream, but respond by steering
// only the turn that emitted them. Never fall back to starting another turn.
export class AsyncQuestions {
  private readonly pending = new Map<number, AsyncRequest>()
  private readonly sending = new Set<number>()
  private readonly seen = new Map<string, Set<string>>()

  constructor(
    private readonly notify: (event: Event) => void,
    private readonly steer: (threadId: string, turnId: string, text: string) => Promise<unknown>,
  ) {}

  list(): AsyncRequest[] {
    return [...this.pending.values()]
  }

  private close(request: AsyncRequest): void {
    if (!this.pending.delete(request.id)) return
    this.notify({
      method: 'server/request/resolved',
      params: { id: request.id, method: request.method, threadId: request.params.threadId },
    })
  }

  reset(): void {
    this.seen.clear()
    for (const request of this.pending.values()) this.close(request)
  }

  observe(event: Event): void {
    if (event.method !== 'item/completed' && event.method !== 'turn/completed' && event.method !== 'thread/closed') return
    const params = record(event.params)
    const threadId = params?.threadId
    const turnId = params?.turnId ?? record(params?.turn)?.id
    if (typeof threadId !== 'string' || !threadId) return
    if (event.method !== 'item/completed') {
      for (const request of this.pending.values()) {
        if (request.params.threadId === threadId && (!turnId || request.params.turnId === turnId)) this.close(request)
      }
      if (typeof turnId === 'string') this.seen.delete(threadId + '/' + turnId)
      else for (const key of this.seen.keys()) if (key.startsWith(threadId + '/')) this.seen.delete(key)
      return
    }
    const item = record(params?.item)
    if (typeof turnId !== 'string' || !turnId || item?.type !== 'agentMessage' || item.delivery !== 'async'
      || typeof item.id !== 'string' || !item.id || !Array.isArray(item.questions) || !item.questions.length) return
    const display = record(record(item.moderation)?.display)
    if (display && display.mode !== 'show') return
    const questions: Question[] = []
    for (const value of item.questions) {
      const row = record(value)
      if (typeof row?.title !== 'string' || !row.title.trim()) return
      const options = Array.isArray(row.options) ? row.options.filter((v): v is string => typeof v === 'string' && !!v.trim()) : []
      questions.push({ title: row.title.trim(), options })
    }
    const key = threadId + '/' + turnId
    const ids = this.seen.get(key) ?? new Set<string>()
    if (ids.has(item.id)) return
    ids.add(item.id)
    this.seen.set(key, ids)
    // Keep local IDs distinct from the app-server's positive request IDs and
    // avoid reusing old Telegram buttons across process restarts.
    const request: AsyncRequest = {
      id: -randomInt(1, 2 ** 47), method: 'codexui/asyncQuestions', receivedAtIso: new Date().toISOString(),
      params: { threadId, turnId, itemId: item.id, questions },
    }
    this.pending.set(request.id, request)
    this.notify({ method: 'server/request', params: request })
  }

  async answer(id: number, answers: unknown): Promise<{ threadId: string; text: string }> {
    const request = this.pending.get(id)
    if (!request || this.sending.has(id)) throw new Error('Question closed or already being answered')
    const { questions, threadId, turnId } = request.params
    if (!Array.isArray(answers) || answers.length !== questions.length ||
        answers.some(value => typeof value !== 'string' || !value.trim())) throw new Error('Incomplete answer')
    const text = questions.map((question, i) => question.title + '\n' + answers[i].trim()).join('\n\n')
    this.sending.add(id)
    try {
      await this.steer(threadId, turnId, text)
      this.close(request)
      return { threadId, text }
    } finally {
      this.sending.delete(id)
    }
  }
}
