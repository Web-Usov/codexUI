import { randomBytes } from 'node:crypto'
import { newProjectPath, type ProjectList, type ProjectSelection, type WorkspaceProjects } from './workspaceProjects.js'
import type { TelegramMedia } from './telegramMedia.js'

export type TelegramPrompt = TelegramMedia & { text?: string; message_id?: number }
type Thread = { id: string; title: string }
type Button = { text: string; callback_data: string }
type Call = (method: string, payload: Record<string, unknown>) => Promise<Record<string, unknown>>

const labels = {
  ru: {
    prompt: 'Чат Codex не выбран. Куда отправить это сообщение?',
    project: 'Выберите проект для нового чата.', default: 'Папка по умолчанию', add: 'Создать проект',
    enter: 'Введите имя новой папки одним сообщением. Родительская папка',
    folder: 'Изменить папку', path: 'Введите полный путь к родительской папке на сервере CodexUI.',
    invalidPath: 'Не удалось открыть папку. Укажите полный путь к существующей папке.',
    invalid: 'Укажите одно имя папки без пути.', confirm: 'Создать проект и открыть в нём новый чат?',
    accept: 'Создать проект и чат', rename: 'Изменить имя', back: 'Назад', more: 'Ещё проекты',
    unavailable: 'Не удалось открыть проект. Проверьте папку или выберите другую.',
    exists: 'Такая папка уже есть. Укажите другое имя.', retryList: 'Обновить список',
    connected: 'Новый чат подключён', stopped: 'Создание чата отменено.',
    waitProject: 'Сначала выберите проект или отмените выбор. Сообщение не отправлено.',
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
    prompt: 'No Codex thread is connected. Where should this message go?',
    project: 'Choose a project for the new thread.', default: 'Default folder', add: 'Create a project',
    enter: 'Send a single folder name. Parent folder',
    folder: 'Change folder', path: 'Send the absolute path to the parent folder on the CodexUI server.',
    invalidPath: 'Cannot open this folder. Enter the absolute path to an existing folder.',
    invalid: 'Enter a single folder name without a path.', confirm: 'Create this project and start a new thread in it?',
    accept: 'Create project and thread', rename: 'Change name', back: 'Back', more: 'More projects',
    unavailable: 'Could not open the project. Check the folder or choose another.',
    exists: 'This folder already exists. Choose another name.', retryList: 'Refresh list',
    connected: 'New thread connected', stopped: 'Thread creation cancelled.',
    waitProject: 'Choose a project or cancel first. Message not sent.',
    expires: 'Choose within 10 minutes.',
    create: 'Create a new thread', list: 'Choose an existing thread', cancel: 'Cancel',
    select: 'Choose a thread for this message.', empty: 'No threads found. Create one?',
    failed: 'Could not load the list. Try again.',
    waiting: 'Choose a thread for the first message or cancel it first.',
    retry: 'This message was not sent. Send it again after choosing a thread.',
    busy: 'The bot is busy. Message not sent. Please try again later.',
    cancelled: 'Cancelled. Message not sent.',
    expired: 'This choice has expired. Resend the message if needed.',
    owner: 'Only the sender can choose a thread.',
    sent: 'Message sent', created: 'to a new thread', error: 'Delivery could not be confirmed. Check the thread in Codex UI.',
  },
}
type View =
  | { kind: 'initial' }
  | { kind: 'threads'; threads: Thread[] }
  | { kind: 'projects'; list?: ProjectList; offset: number }
  | { kind: 'name'; parent: string }
  | { kind: 'confirm'; parent: string; name: string }
  | { kind: 'folder'; parent: string; name: string }

type Pending = {
  senderId: number
  prompt?: TelegramPrompt
  previousThread?: string
  menuId?: number
  locale: keyof typeof labels
  view: View
  buttons: Button[][]
  timer: ReturnType<typeof setTimeout>
}

const localeOf = (code?: string) => /^ru(?:-|$)/i.test(code ?? '') ? 'ru' : 'en'
const pageSize = 7
const folderPrompt = '📁 '

export class TelegramThreadChoices {
  private readonly pending = new Map<number, Pending>()

  constructor(
    private readonly call: Call,
    private readonly list: () => Promise<Thread[]>,
    private readonly projects: WorkspaceProjects | undefined,
    private readonly defaultCwd: string,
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
    if (!item) return
    const t = labels[item.locale]
    await this.call('sendMessage', { chat_id: chatId, text: item.prompt ? t.waiting + ' ' + t.retry : t.waitProject })
  }

  private async show(chatId: number, item: Pending, view: View, notice = ''): Promise<void> {
    if (this.pending.get(chatId) !== item) return
    const t = labels[item.locale]
    const key = 'dest:' + randomBytes(9).toString('hex') + ':'
    const button = (text: string, action: string) => ({ text, callback_data: key + action })
    const rows: Button[][] = []
    let text: string
    if (view.kind === 'initial' || view.kind === 'threads') {
      text = t.prompt
      if (view.kind === 'threads') {
        text = view.threads.length ? t.select : t.empty
        view.threads.forEach((thread, index) => rows.push([button(thread.title, String(index))]))
      }
      rows.push([button(t.create, 'new')])
      if (view.kind === 'initial') rows.push([button(t.list, 'list')])
    } else if (view.kind === 'projects') {
      const { list, offset } = view
      text = [t.project, t.default, this.defaultCwd].join('\n')
      rows.push([button(t.default, 'default')])
      if (list) rows.push([button('➕ ' + t.add, 'add')])
      if (!list) rows.push([button(t.retryList, 'new')])
      const items = list?.items ?? []
      const visible = items.slice(offset, offset + pageSize)
      visible.forEach(({ value, label }, i) => {
        const title = items.some(other => other.value !== value && other.label === label) ? value : label
        const short = Array.from(title.replace(/\s+/g, ' '))
        const name = short.length > 54 ? '…' + short.slice(-53).join('') : short.join('')
        rows.push([button(folderPrompt + name, 'p' + (offset + i))])
      })
      const nav: Button[] = []
      if (offset > 0) nav.push(button('←', 'prev'))
      if (offset + pageSize < items.length) nav.push(button('→', 'next'))
      else if (list?.cursor) nav.push(button(t.more, 'more'))
      if (nav.length) rows.push(nav)
      if (item.prompt) rows.push([button(t.back, 'home')])
    } else if (view.kind === 'name') {
      text = folderPrompt + t.enter + '\n' + view.parent
      rows.push([button(t.back, 'new')])
    } else if (view.kind === 'folder') {
      text = folderPrompt + t.path + '\n' + view.parent
      rows.push([button(t.back, 'confirmView')])
    } else {
      text = folderPrompt + t.confirm + '\n' + newProjectPath(view.parent, view.name)
      rows.push([button(t.accept, 'confirm')], [button(t.rename, 'rename')], [button(t.folder, 'folder')], [button(t.back, 'new')])
    }
    rows.push([button(t.cancel, 'cancel')])
    const replyTo = item.prompt?.message_id
    const payload = {
      chat_id: chatId, text: [text, notice, t.expires].filter(Boolean).join('\n\n'),
      reply_markup: { inline_keyboard: rows },
    }
    if (item.menuId) {
      await this.call('editMessageText', { ...payload, message_id: item.menuId })
    } else {
      const response = await this.call('sendMessage', {
        ...payload,
        ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      })
      item.menuId = (response.result as { message_id?: number } | undefined)?.message_id
    }
    // Only accept buttons actually displayed on this revision of the menu.
    item.buttons = rows
    item.view = view
  }

  async offer(chatId: number, senderId: number, prompt?: TelegramPrompt, language?: string, previousThread?: string): Promise<void> {
    const locale = localeOf(language)
    if (this.has(chatId)) return this.remind(chatId)
    if (this.pending.size >= 100) {
      await this.call('sendMessage', { chat_id: chatId, text: labels[locale].busy })
      return
    }
    const timer = setTimeout(() => this.drop(chatId), 10 * 60_000)
    timer.unref()
    const item: Pending = { senderId, prompt, previousThread, locale, timer, view: { kind: 'initial' }, buttons: [] }
    this.pending.set(chatId, item)
    try {
      if (prompt) await this.show(chatId, item, item.view)
      else await this.showProjects(chatId, item)
    } finally {
      if (!item.menuId && this.pending.get(chatId) === item) this.drop(chatId)
    }
  }

  async showList(chatId: number, senderId: number): Promise<void> {
    const item = this.pending.get(chatId)
    if (!item?.prompt || item.senderId !== senderId || item.view.kind === 'threads') return this.remind(chatId)
    try {
      await this.show(chatId, item, { kind: 'threads', threads: await this.list() })
    } catch {
      if (this.pending.get(chatId) === item) await this.call('sendMessage', { chat_id: chatId, text: labels[item.locale].failed })
    }
  }

  private async showProjects(chatId: number, item: Pending, previous?: ProjectList): Promise<void> {
    const list = await this.projects?.list(previous).catch(() => undefined)
    const offset = previous && list && !list.saved
      ? Math.floor(Math.max(0, Math.min(previous.items.length, list.items.length - 1)) / pageSize) * pageSize : 0
    await this.show(chatId, item, { kind: 'projects', list, offset }, list ? '' : labels[item.locale].failed)
  }

  async input(chatId: number, senderId: number, text: string, reply?: { message_id?: number; text?: string; from?: { is_bot?: boolean } }, language?: string): Promise<boolean> {
    const item = this.pending.get(chatId)
    const t = labels[item?.locale ?? localeOf(language)]
    const view = item?.view
    const acceptsText = view?.kind === 'name' || view?.kind === 'folder'
    const folderReply = reply?.from?.is_bot && Object.values(labels).some(locale =>
      reply.text?.startsWith(folderPrompt + locale.enter) || reply.text?.startsWith(folderPrompt + locale.path))
    if (folderReply && (!acceptsText || reply.message_id !== item?.menuId)) {
      await this.call('sendMessage', { chat_id: chatId, text: t.expired })
      return true
    }
    if (!item) return false
    if (item.senderId !== senderId || !acceptsText || !text || (reply && reply.message_id !== item.menuId)) {
      await this.remind(chatId)
      return true
    }
    if (view.kind === 'folder') {
      const parent = await this.projects?.parentDirectory(text).catch(() => undefined)
      if (this.pending.get(chatId) !== item) return true
      if (!parent) await this.call('sendMessage', { chat_id: chatId, text: t.invalidPath })
      else await this.show(chatId, item, { kind: 'confirm', parent, name: view.name })
      return true
    }
    const parent = view.parent
    try {
      newProjectPath(parent, text)
    } catch {
      await this.call('sendMessage', { chat_id: chatId, text: t.invalid })
      return true
    }
    await this.show(chatId, item, { kind: 'confirm', parent, name: text })
    return true
  }

  async choose(chatId: number, senderId: number, messageId: number | undefined, callbackId: string, data: string, language?: string) {
    const item = this.pending.get(chatId)
    const t = labels[item?.locale ?? localeOf(language)]
    const answer = (text?: string) => this.call('answerCallbackQuery', { callback_query_id: callbackId, text }).catch(() => {})
    if (!item || !messageId || messageId !== item.menuId || !item.buttons.flat().some(b => b.callback_data === data)) return void await answer(t.expired)
    if (senderId !== item.senderId) return void await answer(t.owner)
    void answer()
    const action = data.slice(data.lastIndexOf(':') + 1)
    const view = item.view
    const current = () => this.pending.get(chatId) === item
    const finish = async (text: string) => {
      if (!current()) return
      this.drop(chatId)
      await this.call('editMessageText', {
        chat_id: chatId, message_id: item.menuId, text, reply_markup: { inline_keyboard: [] },
      }).catch(() => {})
    }
    if (action === 'cancel') return finish(item.prompt ? t.cancelled : t.stopped)
    if (action === 'home') return this.show(chatId, item, { kind: 'initial' })
    if (action === 'list') return this.showList(chatId, senderId)
    if (action === 'new') return this.showProjects(chatId, item)
    let project: ProjectSelection | undefined
    if (view.kind === 'projects') {
      if (action === 'more') return this.showProjects(chatId, item, view.list)
      if (action === 'prev' || action === 'next') {
        return this.show(chatId, item, { ...view, offset: view.offset + (action === 'prev' ? -pageSize : pageSize) })
      }
      if (action === 'add') {
        const parent = await this.projects?.baseDirectory(view.list?.items ?? [], item.previousThread).catch(() => '')
        if (!parent) return this.show(chatId, item, view, t.unavailable)
        return this.show(chatId, item, { kind: 'name', parent })
      }
      if (view.list && action.startsWith('p')) {
        const option = view.list.items[Number(action.slice(1))]
        project = { kind: 'existing', path: option.value, saved: view.list.saved }
      }
    }
    if (view.kind === 'folder') return this.show(chatId, item, { ...view, kind: 'confirm' })
    if (view.kind === 'confirm') {
      if (action === 'folder') return this.show(chatId, item, { ...view, kind: 'folder' })
      if (action === 'rename') return this.show(chatId, item, { kind: 'name', parent: view.parent })
      project = { kind: 'create', parent: view.parent, name: view.name }
    }
    const thread = view.kind === 'threads' ? view.threads[Number(action)] : undefined
    if (!thread && !project && action !== 'default') return
    return {
      prompt: item.prompt,
      target: thread?.id ?? null,
      current,
      resolveCwd: async () => {
        if (!project) return this.defaultCwd
        try {
          return await this.projects?.open(project, current)
        } catch (error) {
          const exists = (error as NodeJS.ErrnoException).code === 'EEXIST'
          const next: View = project.kind === 'create' ? { kind: 'name', parent: project.parent } : view
          await this.show(chatId, item, next, exists ? t.exists : t.unavailable)
          return undefined
        }
      },
      finish: (ok: boolean, cwd?: string) => finish(!ok ? t.error : item.prompt
        ? t.sent + ' ' + (thread ? '→ ' + thread.title : t.created) + '.' + (cwd ? '\n' + cwd : '')
        : t.connected + '\n' + cwd),
    }
  }
}

export type TelegramDestination = NonNullable<Awaited<ReturnType<TelegramThreadChoices['choose']>>>
