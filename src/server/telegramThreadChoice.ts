import { randomBytes } from 'node:crypto'
import type { TelegramMedia } from './telegramMedia.js'

export type TelegramPrompt = TelegramMedia & { text?: string; message_id?: number }
type Thread = { id: string; title: string }
type Button = { text: string; callback_data: string }
type Call = (method: string, payload: Record<string, unknown>) => Promise<Record<string, unknown>>

const labels = {
  ru: {
    prompt: 'Чат Codex не выбран. Куда отправить это сообщение?\n\nНовый чат откроется в папке ',
    expires: 'На выбор есть 10 минут.',
    create: 'Создать новый чат', list: 'Выбрать существующий', cancel: 'Отмена',
    select: 'Выберите чат для этого сообщения.', empty: 'Нет доступных чатов. Создать новый?',
    failed: 'Не удалось загрузить список. Попробуйте ещё раз.',
    waiting: 'Сначала выберите чат для первого сообщения или отмените выбор.',
    retry: 'Это сообщение не отправлено. Пришлите его повторно после выбора чата.',
    busy: 'Бот занят. Сообщение не отправлено. Попробуйте позже.',
    cancelled: 'Отменено. Сообщение не отправлено.',
    expired: 'Выбор устарел. Если сообщение ещё нужно, отправьте его заново.',
    owner: 'Выбрать чат может только автор сообщения.',
    sent: 'Сообщение отправлено', created: 'в новый чат', error: 'Не удалось подтвердить отправку. Проверьте чат в Codex UI.',
  },
  en: {
    prompt: 'No Codex thread is connected. Where should this message go?\n\nNew threads open in ',
    expires: 'Choose within 10 minutes.',
    create: 'Create a new thread', list: 'Choose an existing thread', cancel: 'Cancel',
    select: 'Choose a thread for this message.', empty: 'No threads found. Create one?',
    failed: 'Could not load threads. Try again.',
    waiting: 'Choose a thread for the first message or cancel it first.',
    retry: 'This message was not sent. Send it again after choosing a thread.',
    busy: 'The bot is busy. Message not sent. Please try again later.',
    cancelled: 'Cancelled. Message not sent.',
    expired: 'This choice has expired. Resend the message if needed.',
    owner: 'Only the sender can choose a thread.',
    sent: 'Message sent', created: 'to a new thread', error: 'Delivery could not be confirmed. Check the thread in Codex UI.',
  },
}
type Pending = {
  senderId: number
  prompt: TelegramPrompt
  menuId?: number
  key: string
  locale: keyof typeof labels
  threads?: Thread[]
  timer: ReturnType<typeof setTimeout>
}

const localeOf = (code?: string) => /^ru(?:-|$)/i.test(code ?? '') ? 'ru' : 'en'

// One short-lived choice per Telegram chat. Only the button action and a random
// reference travel in callback_data. No file bytes or transcripts are held here.
export class TelegramThreadChoices {
  private readonly pending = new Map<number, Pending>()

  constructor(
    private readonly call: Call,
    private readonly list: () => Promise<Thread[]>,
  ) {}

  drop(chatId: number): void {
    clearTimeout(this.pending.get(chatId)?.timer)
    this.pending.delete(chatId)
  }

  clear(keep?: (senderId: number) => boolean): void {
    for (const [chatId, item] of this.pending) {
      if (!keep?.(item.senderId)) this.drop(chatId)
    }
  }

  has(chatId: number): boolean {
    return this.pending.has(chatId)
  }

  async remind(chatId: number): Promise<void> {
    const item = this.pending.get(chatId)
    if (item) await this.call('sendMessage', { chat_id: chatId, text: labels[item.locale].waiting })
  }

  private keyboard(key: string, locale: keyof typeof labels, threads?: Thread[]): Button[][] {
    const row = (text: string, action: string) => [{ text, callback_data: key + action }]
    const t = labels[locale]
    return [
      ...(threads ?? []).map((thread, index) => row(thread.title, String(index))),
      row(t.create, 'new'),
      ...(threads ? [] : [row(t.list, 'list')]),
      row(t.cancel, 'cancel'),
    ]
  }

  async offer(chatId: number, senderId: number, prompt: TelegramPrompt, cwd: string, language?: string): Promise<void> {
    const locale = localeOf(language)
    const t = labels[locale]
    if (this.has(chatId) || this.pending.size >= 100) {
      const text = this.has(chatId) ? t.waiting + ' ' + t.retry : t.busy
      await this.call('sendMessage', { chat_id: chatId, text })
      return
    }
    const key = 'dest:' + randomBytes(9).toString('hex') + ':'
    const timer = setTimeout(() => this.drop(chatId), 10 * 60_000)
    timer.unref()
    // Register before awaiting Telegram so a token change or rebind can invalidate the menu.
    const item: Pending = { senderId, prompt, key, locale, timer }
    this.pending.set(chatId, item)
    try {
      const response = await this.call('sendMessage', {
        chat_id: chatId,
        text: t.prompt + cwd + '\n' + t.expires,
        ...(prompt.message_id ? { reply_parameters: { message_id: prompt.message_id, allow_sending_without_reply: true } } : {}),
        reply_markup: { inline_keyboard: this.keyboard(key, locale) },
      })
      item.menuId = (response.result as { message_id?: number } | undefined)?.message_id
    } finally {
      if (!item.menuId && this.pending.get(chatId) === item) this.drop(chatId)
    }
  }

  async showList(chatId: number, senderId: number): Promise<void> {
    const item = this.pending.get(chatId)
    if (!item || item.senderId !== senderId || item.threads) return this.remind(chatId)
    const t = labels[item.locale]
    try {
      const threads = await this.list()
      if (this.pending.get(chatId) !== item) return
      await this.call('editMessageText', {
        chat_id: chatId, message_id: item.menuId, text: threads.length ? t.select : t.empty,
        reply_markup: { inline_keyboard: this.keyboard(item.key, item.locale, threads) },
      })
      item.threads = threads
    } catch {
      if (this.pending.get(chatId) === item) await this.call('sendMessage', { chat_id: chatId, text: t.failed })
    }
  }

  async choose(chatId: number, senderId: number, messageId: number | undefined, callbackId: string, data: string, language?: string) {
    const item = this.pending.get(chatId)
    const t = labels[item?.locale ?? localeOf(language)]
    // A Telegram acknowledgement failure must never replay or block a valid choice.
    const answer = (text?: string) => this.call('answerCallbackQuery', { callback_query_id: callbackId, text }).catch(() => {})
    if (!item || !messageId || messageId !== item.menuId || !data.startsWith(item.key)) return void await answer(t.expired)
    if (senderId !== item.senderId) return void await answer(t.owner)
    const action = data.slice(item.key.length)
    const thread = /^\d+$/.test(action) ? item.threads?.[Number(action)] : undefined
    if (action === 'list') {
      void answer()
      if (!item.threads) await this.showList(chatId, senderId)
      return
    }
    if (!thread && action !== 'new' && action !== 'cancel') return void await answer(t.expired)
    this.drop(chatId)
    void answer()
    const finish = (text: string) => this.call('editMessageText', {
      chat_id: chatId, message_id: item.menuId, text, reply_markup: { inline_keyboard: [] },
    }).catch(() => {})
    if (action === 'cancel') return void await finish(t.cancelled)
    return {
      prompt: item.prompt,
      target: thread?.id ?? null,
      finish: (ok: boolean) => finish(ok ? t.sent + ' ' + (thread ? '→ ' + thread.title : t.created) + '.' : t.error),
    }
  }
}
