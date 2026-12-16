import type { AsyncRequest } from './asyncQuestions.js'

type Answer = { text: string; buttonMessageId?: number }
type Dialog = { request: AsyncRequest; chatId: number; title: string; answers: Answer[]; messageId?: number }
export type ButtonReceipt = { chatId: number; title: string; choices: { messageId: number; text: string }[] }
type Call = (method: string, payload: Record<string, unknown>) => Promise<Record<string, unknown>>

// Telegram buttons carry only a short reference. Labels, the target turn and
// partial answers stay on the server and are scoped to this chat.
export class TelegramQuestions {
  private readonly dialogs = new Map<string, Dialog>()

  constructor(
    private readonly call: Call,
    private readonly answer: (id: number, answers: string[], receipt: ButtonReceipt) => Promise<unknown>,
  ) {}

  private key(chatId: number, id: number): string {
    return chatId + ':' + id
  }

  private clearKeyboard(dialog: Dialog): void {
    if (!dialog.messageId) return
    void this.call('editMessageReplyMarkup', {
      chat_id: dialog.chatId, message_id: dialog.messageId, reply_markup: { inline_keyboard: [] },
    }).catch(() => {})
    dialog.messageId = undefined
  }

  close(id?: number, chatId?: number): void {
    for (const [key, dialog] of this.dialogs) {
      if (id !== undefined && dialog.request.id !== id) continue
      if (chatId !== undefined && chatId !== dialog.chatId) continue
      this.dialogs.delete(key)
      this.clearKeyboard(dialog)
    }
  }

  async open(request: AsyncRequest, chatId: number, title: string): Promise<void> {
    const key = this.key(chatId, request.id)
    if (this.dialogs.has(key)) return
    const dialog = { request, chatId, title, answers: [] }
    this.dialogs.set(key, dialog)
    try {
      await this.show(dialog)
    } catch (error) {
      this.dialogs.delete(key)
      throw error
    }
  }

  private async show(dialog: Dialog): Promise<void> {
    const { request, chatId, title, answers } = dialog
    const index = answers.length
    const { questions } = request.params
    const question = questions[index]
    const count = questions.length > 1 ? ' · ' + (index + 1) + '/' + questions.length : ''
    const label = (text: string) => Array.from(text).slice(0, 60).join('')
    const rows = question.options.map((option, i) => [{
      text: (i + 1) + '. ' + label(option), callback_data: ['q', request.id, index, i].join(':'),
    }])
    const body = [question.title, ...question.options.map((option, i) => (i + 1) + '. ' + option)].join('\n')
    const message = {
      chat_id: chatId,
      text: '❓ ' + title + count + '\n' + body + '\n\nЧтобы ответить своими словами, используйте «Ответить» на этом сообщении.',
      ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}),
    }
    // Never ask the user to confirm a truncated choice.
    if (message.text.length > 4096) {
      await this.call('sendMessage', { chat_id: chatId, text: 'Откройте длинный вопрос в Codex UI — ' + title })
      throw new Error('Question exceeds message limit')
    }
    const result = (await this.call('sendMessage', message)).result as { message_id?: number } | undefined
    this.clearKeyboard(dialog)
    dialog.messageId = result?.message_id
    if (!this.dialogs.has(this.key(chatId, request.id))) this.clearKeyboard(dialog)
  }

  async choose(chatId: number, messageId: number | undefined, data: string): Promise<string> {
    const match = /^q:(-\d+):(\d+):(\d+)$/.exec(data)
    const dialog = match && this.dialogs.get(this.key(chatId, Number(match[1])))
    if (!dialog || !messageId || dialog.messageId !== messageId || dialog.answers.length !== Number(match[2])) {
      return 'Вопрос уже закрыт или выбран другой чат.'
    }
    const option = dialog.request.params.questions[dialog.answers.length].options[Number(match[3])]
    if (!option) return 'Такого варианта нет.'
    return this.submit(dialog, { text: option, buttonMessageId: messageId })
  }

  async reply(chatId: number, messageId: number, text: string): Promise<string> {
    for (const dialog of this.dialogs.values()) {
      if (dialog.chatId === chatId && dialog.messageId === messageId) return this.submit(dialog, { text })
    }
    return 'Вопрос уже закрыт или выбран другой чат.'
  }

  private async submit(dialog: Dialog, answer: Answer): Promise<string> {
    const { answers, request } = dialog
    try {
      if (answers.length + 1 < request.params.questions.length) {
        answers.push(answer)
        try {
          await this.show(dialog)
        } catch (error) {
          answers.pop()
          throw error
        }
        return 'Ответ сохранён. Остался следующий вопрос.'
      }
      // Only a button tap needs a visible reply. Free text is already in chat.
      // Snapshot the original question IDs before answering closes the dialogs.
      const completed = [...answers, answer]
      await this.answer(request.id, completed.map(row => row.text), {
        chatId: dialog.chatId, title: dialog.title,
        choices: completed.flatMap(row => row.buttonMessageId
          ? [{ messageId: row.buttonMessageId, text: row.text.trim() }] : []),
      })
      this.close(request.id)
      return 'Ответ передан в Codex.'
    } catch {
      return 'Ответ не принят. Проверьте вопрос в Codex UI.'
    }
  }
}
