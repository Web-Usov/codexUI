export type VoiceReply = (text: string, signal: AbortSignal) => Promise<Buffer | null>
type Recipient = { chatId: number; replyTo: number; current: () => boolean }

// One rendering per completed turn, even when several chats are linked.
// This queue never holds up a text, progress update or interactive request.
export class TelegramVoice {
  private tail = Promise.resolve()
  private readonly jobs = new Set<AbortController>()
  private readonly seen = new Set<string>()

  constructor(
    private readonly render: VoiceReply,
    private readonly url: () => string,
    private readonly report: (success: boolean) => void,
  ) {}

  enqueue(key: string, text: string, recipients: Recipient[]): void {
    if (!recipients.length || this.seen.has(key)) return
    if (this.jobs.size >= 5) { this.report(false); return }
    this.seen.add(key)
    if (this.seen.size > 200) this.seen.delete(this.seen.values().next().value!)
    const job = new AbortController()
    this.jobs.add(job)
    const expires = Date.now() + 120_000
    this.tail = this.tail.then(async () => {
      if (job.signal.aborted || Date.now() > expires || !recipients.some(r => r.current())) return
      const timer = setTimeout(() => { job.abort(); this.report(false) }, 95_000)
      try {
        const audio = await this.render(text, job.signal)
        if (!audio || job.signal.aborted) return
        let successful = true
        const voice = new Blob([new Uint8Array(audio)], { type: 'audio/ogg' })
        for (const { chatId, replyTo, current } of recipients) {
          if (!current() || job.signal.aborted) continue
          const body = new FormData()
          body.set('chat_id', String(chatId))
          body.set('voice', voice, 'reply.ogg')
          body.set('reply_parameters', JSON.stringify({ message_id: replyTo }))
          body.set('disable_notification', 'true')
          try {
            const response = await fetch(this.url(), {
              method: 'POST', body, redirect: 'error', signal: AbortSignal.any([job.signal, AbortSignal.timeout(15_000)]),
            })
            if (!response.ok || (await response.json() as { ok?: boolean }).ok !== true) successful = false
          } catch {
            // Telegram may already have the note. Never retry an ambiguous upload.
            successful = false
          }
        }
        if (!job.signal.aborted) this.report(successful)
      } finally {
        clearTimeout(timer)
      }
    }).catch(() => { if (!job.signal.aborted) this.report(false) }).finally(() => { this.jobs.delete(job) })
  }

  cancel(): void {
    for (const job of this.jobs) job.abort()
  }
}
