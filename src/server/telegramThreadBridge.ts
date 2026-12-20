import { basename, isAbsolute } from 'node:path'
import { escapeHtml, renderTelegramMarkdown } from './telegramMarkdown.js'
import { cachedTelegramImage, loadTelegramPreview, splitTelegramReplyImages, telegramImageType, type TelegramImageCache, type TelegramReplyPart, type TelegramOutgoingImage } from './telegramOutgoingImages.js'
import type { AsyncQuestions, AsyncRequest } from './asyncQuestions.js'
import type { ButtonReceipt } from './telegramQuestions.js'
import { richHistory, richReply, sendRichMessage, type HistoryRow } from './telegramRichMessage.js'
import { TelegramVoice, type VoiceReply } from './telegramVoice.js'
import { TelegramQuestions } from './telegramQuestions.js'
import { TelegramThreadChoices, type TelegramPrompt, type TelegramDestination } from './telegramThreadChoice.js'
import type { WorkspaceProjects } from './workspaceProjects.js'

import {
  downloadTelegramFile, selectTelegramFile, telegramAttachment, TelegramFileTooLarge, type TelegramMedia,
} from './telegramMedia.js'

type TelegramUpdate = {
  update_id?: number
  message?: TelegramMedia & {
    message_id?: number
    text?: string
    reply_to_message?: { message_id?: number; text?: string; from?: { is_bot?: boolean } }
    from?: {
      id?: number
      language_code?: string
    }
    chat?: {
      id?: number
    }
  }
  callback_query?: {
    id?: string
    data?: string
    from?: {
      id?: number
      language_code?: string
    }
    message?: {
      message_id?: number
      chat?: {
        id?: number
      }
    }
  }
}

type AppServerLike = {
  rpc: (method: string, params: unknown) => Promise<unknown>
  onNotification: (listener: (value: { method: string; params: unknown }) => void) => () => void
}

type TelegramThreadBridgeOptions = {
  projects?: WorkspaceProjects
  asyncQuestions?: Pick<AsyncQuestions, 'answer' | 'list'>
  voiceReply?: VoiceReply
  transcribeVoice?: (data: Buffer, mime?: string) => Promise<string>
  readThreadTitle?: (threadId: string) => Promise<string>
  onChatSeen?: (chatId: number) => void
}

export type TelegramBridgeStatus = {
  configured: boolean
  active: boolean
  mappedChats: number
  mappedThreads: number
  allowedUsers: number
  allowAllUsers: boolean
  lastError: string
}

type TelegramMessageOptions = {
  sent?: (message: unknown) => void
  replyMarkup?: unknown
  canSend?: () => boolean
  header?: { title: string; progress: boolean; user?: boolean }
  media?: { parts: TelegramReplyPart[]; cache: TelegramImageCache }
}

type TelegramBotCommand = {
  command: string
  description: string
}

const TELEGRAM_MESSAGE_MAX_LENGTH = 3500
const MESSAGE_MARKERS = { user: '🔵', progress: '🟡', final: '🟢' }
const TELEGRAM_BOT_COMMANDS: TelegramBotCommand[] = [
  { command: 'start', description: 'Show quick start and thread picker' },
  { command: 'threads', description: 'List recent threads to connect' },
  { command: 'newthread', description: 'Choose or create a project for a new thread' },
  { command: 'thread', description: 'Connect existing thread: /thread <id>' },
  { command: 'current', description: 'Show currently connected thread' },
  { command: 'history', description: 'Show recent history for current thread' },
  { command: 'status', description: 'Show bridge and mapping status' },
  { command: 'whoami', description: 'Show your Telegram IDs' },
  { command: 'help', description: 'Show available commands' },
]

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (payload instanceof Error && payload.message.trim().length > 0) {
    return payload.message
  }

  const record = asRecord(payload)
  if (!record) return fallback

  const error = record.error
  if (typeof error === 'string' && error.length > 0) return error

  const nestedError = asRecord(error)
  if (nestedError && typeof nestedError.message === 'string' && nestedError.message.length > 0) {
    return nestedError.message
  }

  return fallback
}

type NormalizedTelegramAllowlist = {
  allowAllUsers: boolean
  allowedUserIds: number[]
}

function normalizeTelegramAllowlist(values: unknown): NormalizedTelegramAllowlist {
  const rawValues = Array.isArray(values) ? values : []
  const allowAllUsers = rawValues.some((value) => typeof value === 'string' && value.trim() === '*')
  const allowedUserIds = Array.from(new Set(rawValues
    .map((value) => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.trunc(value)
      }
      if (typeof value === 'string' && value.trim().length > 0) {
        const normalized = value.trim().replace(/^(telegram|tg):/i, '').trim()
        if (/^-?\d+$/.test(normalized)) {
          return Number.parseInt(normalized, 10)
        }
      }
      return Number.NaN
    })
    .filter((value) => Number.isFinite(value)))).slice(0, 100)
  return { allowAllUsers, allowedUserIds }
}

function splitTelegramText(text: string, maxLength = TELEGRAM_MESSAGE_MAX_LENGTH): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []
  if (normalized.length <= maxLength) return [normalized]

  const chunks: string[] = []
  let remaining = normalized

  while (remaining.length > maxLength) {
    let splitIndex = remaining.lastIndexOf('\n\n', maxLength)
    if (splitIndex < Math.floor(maxLength * 0.5)) {
      splitIndex = remaining.lastIndexOf('\n', maxLength)
    }
    if (splitIndex < Math.floor(maxLength * 0.5)) {
      splitIndex = remaining.lastIndexOf(' ', maxLength)
    }
    if (splitIndex <= 0) {
      splitIndex = maxLength
    }

    const chunk = remaining.slice(0, splitIndex).trim()
    if (chunk) chunks.push(chunk)
    remaining = remaining.slice(splitIndex).trim()
  }

  if (remaining) chunks.push(remaining)
  return chunks
}

function isProgressPhase(phase: unknown): boolean {
  return phase === 'commentary' || phase === 'partial_answer'
}

function isVisible(item: Record<string, unknown>): boolean {
  const display = asRecord(asRecord(item.moderation)?.display)
  return !display || display.mode === 'show'
}

function visibleAgentText(item: Record<string, unknown> | null): string {
  if (item?.type !== 'agentMessage' || typeof item.text !== 'string' || !isVisible(item)) return ''
  return item.text.trim()
}

type ThreadMessage =
  | { kind: 'progress' | 'user'; text: string }
  | { kind: 'preview'; path: string }
  | { kind: 'final'; text: string; turnId: string; voice?: TelegramVoice }

function progressMessage(item: Record<string, unknown>): ThreadMessage | null {
  // WebUI renders a completed imageView as a standalone assistant image.
  // It has neither a text phase nor Markdown to parse.
  if (item.type === 'imageView' && isVisible(item) && typeof item.path === 'string' && isAbsolute(item.path)) {
    return { kind: 'preview', path: item.path }
  }
  const text = isProgressPhase(item.phase) ? visibleAgentText(item) : ''
  return text ? { kind: 'progress', text } : null
}

function finalReply(turn: Record<string, unknown> | null): string {
  const items = Array.isArray(turn?.items) ? turn.items : []
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = asRecord(items[index])
    if (item?.type !== 'agentMessage' || item.delivery === 'async' || isProgressPhase(item.phase)) continue
    // Older providers omit phase. Only consider these messages at turn completion.
    return visibleAgentText(item)
  }
  return ''
}

function telegramTitle(value: string): string {
  const title = value.trim().replace(/\s+/g, ' ')
  const chars = Array.from(title.slice(0, 256))
  return chars.length > 120 ? chars.slice(0, 119).join('') + '…' : title || 'Без названия'
}

type ThreadDelivery = {
  title?: string
  chats: Set<number>
  progressTurnId: string
  progressIds: Set<string>
  completedTurnId: string
  pending: Promise<void>
}

export class TelegramThreadBridge {
  private token: string
  private readonly appServer: AppServerLike
  private allowAllUsers = false
  private allowedUserIds = new Set<number>()
  private readonly threadIdByChatId = new Map<number, string>()
  private readonly choices: TelegramThreadChoices
  private readonly deliveryByThreadId = new Map<string, ThreadDelivery>()
  private sendProgress = false
  private readonly voiceReply?: VoiceReply
  private voice?: TelegramVoice
  private voiceError = ''
  private readonly bindings = new Map<number, symbol>()
  private active = false
  private pollingTask: Promise<void> | null = null
  private nextUpdateOffset = 0
  private lastError = ''
  private readonly questions?: TelegramQuestions
  private readonly pendingQuestions?: () => AsyncRequest[]
  private readonly transcribeVoice?: TelegramThreadBridgeOptions['transcribeVoice']
  private readonly readThreadTitle?: TelegramThreadBridgeOptions['readThreadTitle']
  private readonly onChatSeen?: (chatId: number) => void

  constructor(appServer: AppServerLike, options: TelegramThreadBridgeOptions = {}) {
    this.appServer = appServer
    this.token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? ''
    this.choices = new TelegramThreadChoices(
      (method, payload) => this.callTelegramApi(method, payload),
      () => this.listRecentThreads(),
      options.projects,
      process.env.TELEGRAM_DEFAULT_CWD?.trim() || process.cwd(),
    )
    this.configureAllowedUserIds(
      (process.env.TELEGRAM_ALLOWED_USER_IDS ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    )
    this.onChatSeen = options.onChatSeen
    this.readThreadTitle = options.readThreadTitle
    this.transcribeVoice = options.transcribeVoice
    this.voiceReply = options.voiceReply
    const pending = options.asyncQuestions
    if (pending) {
      this.pendingQuestions = () => pending.list()
      this.questions = new TelegramQuestions(
        (method, payload) => this.callTelegramApi(method, payload),
        async (id, answers, receipt) => {
          const token = this.token
          const threadId = this.threadIdByChatId.get(receipt.chatId)
          const delivery = threadId && this.deliveryByThreadId.get(threadId)
          const accepted = await pending.answer(id, answers)
          if (delivery && accepted.threadId === threadId && token === this.token && receipt.choices.length) {
            this.enqueueButtonReceipt(delivery, receipt)
          }
        },
      )
    }
  }

  start(): void {
    if (!this.token || this.active) return
    this.active = true
    void this.syncBotCommands().catch(() => {})
    void this.notifyOnlineForKnownChats().catch(() => {})
    this.pollingTask = this.pollLoop()
    this.appServer.onNotification((notification) => {
      this.handleNotification(notification)
    })
  }

  stop(): void {
    this.voice?.cancel()
    this.choices.clear()
    this.questions?.close()
    this.active = false
  }

  private async pollLoop(): Promise<void> {
    while (this.active) {
      try {
        const token = this.token
        const updates = await this.getUpdates()
        this.lastError = ''
        for (const update of updates) {
          if (!this.active || token !== this.token) break
          const updateId = typeof update.update_id === 'number' ? update.update_id : -1
          if (updateId >= 0) {
            this.nextUpdateOffset = Math.max(this.nextUpdateOffset, updateId + 1)
          }
          await this.handleIncomingUpdate(update)
        }
      } catch (error) {
        this.lastError = getErrorMessage(error, 'Telegram polling failed')
        await new Promise((resolve) => setTimeout(resolve, 1500))
      }
    }
  }

  private async getUpdates(): Promise<TelegramUpdate[]> {
    if (!this.token) {
      throw new Error('Telegram bot token is not configured')
    }
    const token = this.token
    const response = await fetch(this.apiUrl('getUpdates'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timeout: 45,
        offset: this.nextUpdateOffset,
        allowed_updates: ['message', 'callback_query'],
      }),
    })
    const payload = asRecord(await response.json())
    if (token !== this.token || !this.active) return []
    const result = Array.isArray(payload?.result) ? payload.result : []
    return result as TelegramUpdate[]
  }

  private apiUrl(method: string): string {
    return `https://api.telegram.org/bot${this.token}/${method}`
  }

  configureToken(token: string): void {
    const normalizedToken = token.trim()
    if (!normalizedToken) {
      throw new Error('Telegram bot token is required')
    }
    if (this.token && this.token !== normalizedToken) {
      this.choices.clear()
      this.questions?.close()
      this.voice?.cancel()
      this.bindings.clear()
      this.deliveryByThreadId.clear()
      this.threadIdByChatId.clear()
      this.nextUpdateOffset = 0
    }
    this.token = normalizedToken
    void this.syncBotCommands().catch(() => {})
  }

  getStatus(): TelegramBridgeStatus {
    return {
      configured: this.token.length > 0,
      active: this.active,
      mappedChats: this.threadIdByChatId.size,
      mappedThreads: this.deliveryByThreadId.size,
      allowedUsers: this.allowedUserIds.size,
      allowAllUsers: this.allowAllUsers,
      lastError: this.lastError || this.voiceError,
    }
  }

  updateThreadTitle(threadId: string, title: string): void {
    const delivery = this.deliveryByThreadId.get(threadId)
    if (delivery) delivery.title = title ? telegramTitle(title) : undefined
  }

  private async resolveThreadTitle(threadId: string): Promise<string> {
    // Metadata is optional. A stalled lookup must not block the delivery queue.
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const title = await Promise.race([
        this.readThreadTitle?.(threadId),
        new Promise<string>(resolve => { timer = setTimeout(() => resolve(''), 2000) }),
      ])
      return telegramTitle(title ?? '')
    } catch {
      return 'Без названия'
    } finally {
      clearTimeout(timer)
    }
  }

  configureVoice(enabled: boolean): void {
    this.voiceError = ''
    if (!enabled) {
      this.voice?.cancel()
      this.voice = undefined
    } else if (this.voiceReply && !this.voice) {
      this.voice = new TelegramVoice(this.voiceReply, () => this.apiUrl('sendVoice'), success => {
        this.voiceError = success ? '' : 'Voice reply unavailable'
      })
    }
  }

  configureProgress(enabled: boolean): void {
    this.sendProgress = enabled
  }

  configureAllowedUserIds(allowedUserIds: unknown): void {
    const normalized = normalizeTelegramAllowlist(allowedUserIds)
    if (this.allowAllUsers !== normalized.allowAllUsers || [...this.allowedUserIds].some(id => !normalized.allowedUserIds.includes(id))) {
      this.voice?.cancel()
    }
    this.allowAllUsers = normalized.allowAllUsers
    this.allowedUserIds = new Set(normalized.allowedUserIds)
    this.choices.clear(id => this.isAllowedSender(id))
  }

  connectThread(threadId: string, chatId: number, token?: string): void {
    const normalizedThreadId = threadId.trim()
    if (!normalizedThreadId) {
      throw new Error('threadId is required')
    }
    if (!Number.isFinite(chatId)) {
      throw new Error('chatId must be a number')
    }
    if (typeof token === 'string' && token.trim().length > 0) {
      this.configureToken(token)
    }
    if (!this.token) {
      throw new Error('Telegram bot token is not configured')
    }
    this.bindChatToThread(chatId, normalizedThreadId)
    this.markChatSeen(chatId)
    this.start()
    void this.sendOnlineMessage(chatId).catch(() => {})
  }

  private markChatSeen(chatId: number): void {
    if (!Number.isFinite(chatId)) return
    this.onChatSeen?.(Math.trunc(chatId))
  }

  private async sendTelegramMessage(
    chatId: number,
    text: string,
    options: TelegramMessageOptions = {},
  ): Promise<void> {
    if (options.media) {
      const { media, ...plainOptions } = options
      for (const part of media.parts) {
        if (options.canSend && !options.canSend()) return
        if (part.type === 'text') await this.sendTelegramMessage(chatId, part.text, plainOptions)
        else {
          const image = await cachedTelegramImage(media.cache, part.source)
          if (options.canSend && !options.canSend()) return
          let sent = false
          if (image) {
            try { sent = await this.sendImageRequest(chatId, image, part.alt, plainOptions) }
            catch { this.lastError = 'Telegram image delivery failed' }
          }
          if (options.canSend && !options.canSend()) return
          if (!sent) await this.sendTelegramMessage(chatId, `[Image unavailable] ${part.alt || 'Image'}\n${part.source}`, plainOptions)
        }
      }
      return
    }
    const chunks = splitTelegramText(text)
    if (chunks.length === 0) return
    const { header } = options
    const marker = MESSAGE_MARKERS[header?.user ? 'user' : header?.progress ? 'progress' : 'final']

    for (let index = 0; index < chunks.length; index += 1) {
      if (options.canSend && !options.canSend()) return
      const chunk = chunks[index]
      const replyMarkup = index === 0 ? options.replyMarkup : undefined
      await this.sendFormattedMessage(chatId, plain => {
        const title = header && (plain ? header.title : `<b>${escapeHtml(header.title)}</b>`)
        const prefix = header ? `${marker} ${title}\n` : ''
        if (header?.user) return prefix + (plain ? chunk : escapeHtml(chunk))
        return prefix + renderTelegramMarkdown(chunk, { progress: header?.progress, plain })
      }, replyMarkup, options.canSend, options.sent)
    }
  }

  private async sendFormattedMessage(
    chatId: number, render: (plain: boolean) => string, replyMarkup?: unknown, canSend?: () => boolean, sent?: (message: unknown) => void,
  ): Promise<void> {
    const html = render(false)
    try {
      await this.sendMessageRequest(chatId, html, { replyMarkup, parseMode: 'HTML', sent })
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') throw error
      if (canSend && !canSend()) return
      await this.sendMessageRequest(chatId, render(true), { replyMarkup, sent })
    }
  }

  private async sendImageRequest(chatId: number, image: TelegramOutgoingImage, alt: string, options: TelegramMessageOptions): Promise<boolean> {
    const header = options.header
    const marker = MESSAGE_MARKERS[header?.progress ? 'progress' : 'final']
    const caption = header
      ? `${marker} <b>${escapeHtml(header.title.slice(0, 500).replace(/[\uD800-\uDBFF]$/u, ''))}</b>\n${escapeHtml(alt.slice(0, 500).replace(/[\uD800-\uDBFF]$/u, ''))}`.trimEnd()
      : escapeHtml(alt.slice(0, 1000).replace(/[\uD800-\uDBFF]$/u, ''))
    const upload = async (method: 'sendPhoto' | 'sendDocument'): Promise<boolean> => {
      if (options.canSend && !options.canSend()) return false
      const field = method === 'sendPhoto' ? 'photo' : 'document'
      let body: string | FormData
      let headers: Record<string, string> | undefined
      if (image.kind === 'url') {
        body = JSON.stringify({ chat_id: chatId, [field]: image.url, caption, parse_mode: 'HTML' })
        headers = { 'Content-Type': 'application/json' }
      } else {
        body = new FormData()
        body.set('chat_id', String(chatId)); body.set('caption', caption); body.set('parse_mode', 'HTML')
        body.set(field, image.blob, image.name)
      }
      const response = await fetch(this.apiUrl(method), { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(15_000) })
      const parsed = asRecord(await response.json())
      if (response.ok && parsed?.ok === true) {
        options.sent?.(parsed.result)
        return true
      }
      // Only a definite API rejection permits a document fallback. Network errors
      // and timeouts are ambiguous; never upload the same image again after them.
      if (method === 'sendPhoto' && image.kind === 'file' && parsed?.ok === false
        && (response.status === 400 || parsed.error_code === 400)) return upload('sendDocument')
      throw new Error('Telegram image delivery failed')
    }
    return upload(telegramImageType(image) === 'document' ? 'sendDocument' : 'sendPhoto')
  }

  private async sendMessageRequest(
    chatId: number,
    text: string,
    options: { replyMarkup?: unknown; parseMode?: 'HTML'; sent?: (message: unknown) => void } = {},
  ): Promise<void> {
    const payload: Record<string, unknown> = { chat_id: chatId, text }
    if (options.replyMarkup) {
      payload.reply_markup = options.replyMarkup
    }
    if (options.parseMode) {
      payload.parse_mode = options.parseMode
    }
    const response = await this.callTelegramApi('sendMessage', payload)
    options.sent?.(response.result)
  }

  private async syncBotCommands(): Promise<void> {
    if (!this.token) return
    await this.callTelegramApi('setMyCommands', {
      commands: TELEGRAM_BOT_COMMANDS,
    })
  }

  private async callTelegramApi(method: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const response = await fetch(this.apiUrl(method), {
      method: 'POST',
      signal: AbortSignal.timeout(15_000), redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const parsed = asRecord(await response.json())
    const ok = parsed?.ok === true
    if (!response.ok || !ok) {
      const description = typeof parsed?.description === 'string' ? parsed.description : ''
      const statusPart = `${String(response.status)} ${response.statusText}`.trim()
      throw new Error(description || statusPart || `Telegram API ${method} failed`)
    }
    return parsed ?? {}
  }

  private async sendOnlineMessage(chatId: number): Promise<void> {
    await this.sendTelegramMessage(chatId, 'Codex thread bridge went online.')
  }

  private async notifyOnlineForKnownChats(): Promise<void> {
    const knownChatIds = Array.from(this.threadIdByChatId.keys())
    for (const chatId of knownChatIds) {
      await this.sendOnlineMessage(chatId)
    }
  }

  private async handleIncomingUpdate(update: TelegramUpdate): Promise<void> {
    if (update.callback_query) {
      await this.handleCallbackQuery(update.callback_query)
      return
    }

    const message = update.message
    const chatId = message?.chat?.id
    const senderId = message?.from?.id
    const text = message?.text?.trim() ?? ''
    if (!message || typeof chatId !== 'number' || (!text && !selectTelegramFile(message))) return
    if (!this.isAllowedSender(senderId)) {
      await this.sendTelegramMessage(chatId, this.unauthorizedMessage(senderId))
      return
    }
    this.markChatSeen(chatId)

    const reply = message.reply_to_message
    if (text && reply?.message_id && reply.from?.is_bot && reply.text?.startsWith('❓ ') && this.questions) {
      const result = await this.questions.reply(chatId, reply.message_id, text)
      await this.sendTelegramMessage(chatId, result)
      return
    }

    if (text === '/start' || text === '/threads') {
      if (text === '/start') await this.sendTelegramMessage(chatId, this.helpMessage())
      if (this.choices.has(chatId)) await this.choices.showList(chatId, senderId)
      else await this.sendThreadPicker(chatId)
      return
    }

    const threadCommand = text.match(/^\/thread\s+(\S+)$/)
    if ((threadCommand || text === '/newthread') && this.choices.has(chatId)) {
      await this.choices.remind(chatId)
      return
    }

    if (text === '/newthread') {
      await this.choices.offer(chatId, senderId, undefined, message.from?.language_code, this.threadIdByChatId.get(chatId))
      return
    }

    if (threadCommand) {
      const threadId = threadCommand[1]
      this.bindChatToThread(chatId, threadId)
      await this.sendTelegramMessage(chatId, `Mapped to thread: ${threadId}`)
      return
    }

    if (text === '/current') {
      const threadId = this.threadIdByChatId.get(chatId)
      await this.sendTelegramMessage(chatId, threadId
        ? `Current thread: \`${threadId}\``
        : 'No thread is connected for this chat yet. Use /threads, /newthread, or /thread <id>.')
      return
    }

    if (text === '/history') {
      const threadId = this.threadIdByChatId.get(chatId)
      if (!threadId) {
        await this.sendTelegramMessage(chatId, 'No thread is connected for this chat yet. Use /threads or /newthread first.')
        return
      }
      await this.sendThreadHistory(chatId, threadId)
      return
    }

    if (text === '/status') {
      const status = this.getStatus()
      const mappedThreadId = this.threadIdByChatId.get(chatId) ?? 'none'
      await this.sendTelegramMessage(
        chatId,
        [
          '**Bridge status**',
          `configured: ${String(status.configured)}`,
          `active: ${String(status.active)}`,
          `mapped chats: ${String(status.mappedChats)}`,
          `mapped threads: ${String(status.mappedThreads)}`,
          `allowed users: ${String(status.allowedUsers)}`,
          `allow all users: ${String(status.allowAllUsers)}`,
          `chat ${String(chatId)} thread: \`${mappedThreadId}\``,
          status.lastError ? `last error: ${status.lastError}` : '',
        ].filter(Boolean).join('\n'),
      )
      return
    }

    if (text === '/whoami') {
      const normalizedSenderId = typeof senderId === 'number' && Number.isFinite(senderId)
        ? String(Math.trunc(senderId))
        : 'unknown'
      const normalizedChatId = String(Math.trunc(chatId))
      await this.sendTelegramMessage(
        chatId,
        [
          '**Identity**',
          `telegram user id: \`${normalizedSenderId}\``,
          `chat id: \`${normalizedChatId}\``,
          `authorized: ${String(this.isAllowedSender(senderId))}`,
          this.allowAllUsers ? 'allowlist mode: `*`' : 'allowlist mode: explicit ids',
        ].join('\n'),
      )
      return
    }

    if (text === '/help') {
      await this.sendTelegramMessage(chatId, this.helpMessage())
      return
    }

    if (await this.choices.input(chatId, senderId, text, reply, message.from?.language_code)) return
    const mapped = this.threadIdByChatId.get(chatId)
    if (!mapped) {
      await this.choices.offer(chatId, senderId, message, message.from?.language_code)
      return
    }
    await this.forwardPrompt(chatId, senderId, message, mapped)
  }

  private async forwardPrompt(
    chatId: number, senderId: number, message: TelegramPrompt | undefined, target: string | null, choice?: TelegramDestination,
  ): Promise<void> {
    const token = this.token
    const mapped = this.threadIdByChatId.get(chatId)
    const current = () => this.active && this.token === token && this.isAllowedSender(senderId) && (!choice || choice.current())
    const file = message && selectTelegramFile(message)
    let params: Record<string, unknown> = { input: [{ type: 'text', text: message?.text?.trim() ?? '' }] }
    if (message && file) {
      try {
        const bytes = await downloadTelegramFile(file, token, async id =>
          (await this.callTelegramApi('getFile', { file_id: id })).result)
        if (!current()) return
        if (message.voice) {
          const transcript = (await this.transcribeVoice?.(bytes, file.mime_type))?.trim()
          if (!transcript) throw new Error('Empty transcription')
          const prompt = [message.caption?.trim(), transcript].filter(Boolean).join('\n\n')
          params = { input: [{ type: 'text', text: prompt }] }
        } else {
          params = await telegramAttachment(message, file, bytes)
        }
      } catch (error) {
        if (!current()) return
        await this.sendTelegramMessage(chatId, error instanceof TelegramFileTooLarge
          ? 'Файл превышает лимит Telegram в 20 МБ.'
          : message.voice
            ? 'Не удалось распознать голосовое сообщение. Проверьте диктовку в Codex UI или отправьте текст.'
            : 'Не удалось получить файл. Попробуйте отправить его ещё раз.')
        await choice?.finish(false)
        return
      }
    }
    if (!current()) return
    if (mapped !== this.threadIdByChatId.get(chatId)) {
      await this.sendTelegramMessage(chatId, 'Выбран другой чат. Отправьте сообщение заново.')
      return
    }
    // Prepare media before creating any folder or thread. A recoverable project
    // error keeps the same original message and menu for another choice.
    const cwd = target ? undefined : await choice?.resolveCwd()
    if ((!target && !cwd) || !current()) return
    try {
      const threadId = target ?? await this.createThread(cwd!)
      if (!current() || mapped !== this.threadIdByChatId.get(chatId)) return
      if (choice) this.bindChatToThread(chatId, threadId, true)
      if (message) await this.appServer.rpc('turn/start', { threadId, ...params })
      await choice?.finish(true, cwd)
    } catch (error) {
      if (!current()) return
      if (choice) await choice.finish(false)
      const reason = getErrorMessage(error, 'Failed to forward message to thread')
      await this.sendTelegramMessage(chatId, `Forward failed: ${reason}`)
    }
  }

  private async handleCallbackQuery(callbackQuery: NonNullable<TelegramUpdate['callback_query']>): Promise<void> {
    const callbackId = typeof callbackQuery.id === 'string' ? callbackQuery.id : ''
    const data = typeof callbackQuery.data === 'string' ? callbackQuery.data : ''
    const chatId = callbackQuery.message?.chat?.id
    const senderId = callbackQuery.from?.id
    if (!this.isAllowedSender(senderId)) {
      if (callbackId) {
        await this.answerCallbackQuery(callbackId, this.unauthorizedCallbackMessage(senderId))
      }
      if (typeof chatId === 'number') {
        await this.sendTelegramMessage(chatId, this.unauthorizedMessage(senderId))
      }
      return
    }
    if (typeof chatId === 'number') {
      this.markChatSeen(chatId)
    }
    if (!callbackId) return

    if (data.startsWith('q:') && typeof chatId === 'number' && this.questions) {
      const result = await this.questions.choose(chatId, callbackQuery.message?.message_id, data)
      await this.answerCallbackQuery(callbackId, result)
      return
    }

    if (data.startsWith('dest:') && typeof chatId === 'number') {
      const token = this.token
      const choice = await this.choices.choose(chatId, senderId, callbackQuery.message?.message_id, callbackId, data, callbackQuery.from?.language_code)
      if (!choice || !choice.current() || !this.active || token !== this.token || !this.isAllowedSender(senderId)) return
      await this.forwardPrompt(chatId, senderId, choice.prompt, choice.target, choice)
      return
    }

    if (!data.startsWith('thread:') || typeof chatId !== 'number' || this.choices.has(chatId)) {
      await this.answerCallbackQuery(callbackId, 'Invalid selection')
      return
    }

    const threadId = data.slice('thread:'.length).trim()
    if (!threadId) {
      await this.answerCallbackQuery(callbackId, 'Invalid thread id')
      return
    }

    this.bindChatToThread(chatId, threadId)
    await this.answerCallbackQuery(callbackId, 'Thread connected')
    await this.sendTelegramMessage(chatId, `Connected to thread: ${threadId}`)
    await this.sendThreadHistory(chatId, threadId)
  }

  private isAllowedSender(senderId: unknown): senderId is number {
    if (this.allowAllUsers) {
      return typeof senderId === 'number' && Number.isFinite(senderId)
    }
    return typeof senderId === 'number'
      && Number.isFinite(senderId)
      && this.allowedUserIds.has(Math.trunc(senderId))
  }

  private unauthorizedMessage(senderId: unknown): string {
    const normalizedSenderId = typeof senderId === 'number' && Number.isFinite(senderId)
      ? String(Math.trunc(senderId))
      : 'unknown'
    return `Unauthorized sender.\n\nYour Telegram user ID: ${normalizedSenderId}\nAdd this ID to the bot allowlist before using the bridge.`
  }

  private unauthorizedCallbackMessage(senderId: unknown): string {
    if (typeof senderId === 'number' && Number.isFinite(senderId)) {
      return `Unauthorized: ${String(Math.trunc(senderId))}`
    }
    return 'Unauthorized sender'
  }

  private helpMessage(): string {
    const rows = TELEGRAM_BOT_COMMANDS.map((command) => `/${command.command} - ${command.description}`)
    return ['**Available commands**', ...rows].join('\n')
  }

  private async answerCallbackQuery(callbackQueryId: string, text: string): Promise<void> {
    await this.callTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
    })
  }

  private async sendThreadPicker(chatId: number): Promise<void> {
    const threads = await this.listRecentThreads()
    if (threads.length === 0) {
      await this.sendTelegramMessage(chatId, 'No threads found. Send /newthread to create one.')
      return
    }

    const inlineKeyboard = threads.map((thread) => [
      {
        text: thread.title,
        callback_data: `thread:${thread.id}`,
      },
    ])

    await this.sendTelegramMessage(chatId, 'Select a thread to connect:', {
      replyMarkup: { inline_keyboard: inlineKeyboard },
    })
  }

  private async listRecentThreads(): Promise<Array<{ id: string; title: string }>> {
    const payload = asRecord(await this.appServer.rpc('thread/list', {
      archived: false,
      limit: 20,
      sortKey: 'updated_at',
      modelProviders: [],
    }))
    const rows = Array.isArray(payload?.data) ? payload.data : []
    const threads: Array<{ id: string; title: string }> = []
    for (const row of rows) {
      const record = asRecord(row)
      const id = typeof record?.id === 'string' ? record.id.trim() : ''
      if (!id) continue
      const name = typeof record?.name === 'string' ? record.name.trim() : ''
      const preview = typeof record?.preview === 'string' ? record.preview.trim() : ''
      const cwd = typeof record?.cwd === 'string' ? record.cwd.trim() : ''
      const projectName = cwd ? basename(cwd) : 'project'
      const threadTitle = (name || preview || id).replace(/\s+/g, ' ').trim()
      const title = `${projectName}/${threadTitle}`.slice(0, 64)
      threads.push({ id, title })
    }
    return threads
  }

  private async createThread(cwd: string): Promise<string> {
    const response = asRecord(await this.appServer.rpc('thread/start', { cwd }))
    const thread = asRecord(response?.thread)
    const threadId = typeof thread?.id === 'string' ? thread.id : ''
    if (!threadId) {
      throw new Error('thread/start did not return thread id')
    }
    return threadId
  }

  private bindChatToThread(chatId: number, threadId: string, fromChoice = false): void {
    if (!fromChoice) this.choices.drop(chatId)
    const previousThreadId = this.threadIdByChatId.get(chatId)
    if (previousThreadId && previousThreadId !== threadId) {
      this.questions?.close(undefined, chatId)
      const previous = this.deliveryByThreadId.get(previousThreadId)
      previous?.chats.delete(chatId)
      if (!previous?.chats.size) this.deliveryByThreadId.delete(previousThreadId)
    }
    if (previousThreadId !== threadId) this.bindings.set(chatId, Symbol())
    this.threadIdByChatId.set(chatId, threadId)
    const delivery = this.deliveryByThreadId.get(threadId) ?? {
      chats: new Set<number>(),
      progressTurnId: '',
      progressIds: new Set<string>(),
      completedTurnId: '',
      pending: Promise.resolve(),
    }
    delivery.chats.add(chatId)
    this.deliveryByThreadId.set(threadId, delivery)
    for (const request of this.pendingQuestions?.() ?? []) {
      if (request.params.threadId === threadId) this.enqueueQuestion(request, delivery, [chatId])
    }
  }

  private enqueueButtonReceipt(delivery: ThreadDelivery, { chatId, title, choices }: ButtonReceipt): void {
    const token = this.token
    // Keep callback acknowledgement independent of Telegram delivery. A failed
    // confirmation must never repeat an already accepted turn/steer.
    delivery.pending = delivery.pending.then(async () => {
      for (const { messageId, text } of choices) {
        if (!this.active || token !== this.token || !delivery.chats.has(chatId)) return
        try {
          await this.callTelegramApi('sendMessage', {
            chat_id: chatId, parse_mode: 'HTML',
            text: `${MESSAGE_MARKERS.user} <b>${escapeHtml(title)}</b>\n${escapeHtml(text)}`,
            reply_parameters: { message_id: messageId, allow_sending_without_reply: true },
          })
        } catch {
          this.lastError = 'Telegram answer confirmation failed'
        }
      }
    })
  }

  private enqueueQuestion(request: AsyncRequest, delivery: ThreadDelivery, chats = [...delivery.chats]): void {
    const token = this.token
    const current = () => this.active && token === this.token && this.pendingQuestions?.().includes(request)
    delivery.pending = delivery.pending.then(async () => {
      if (!current()) return
      const title = delivery.title ?? await this.resolveThreadTitle(request.params.threadId)
      for (const chatId of chats) {
        if (!current() || !delivery.chats.has(chatId)) continue
        try {
          await this.questions?.open(request, chatId, title)
        } catch {
          this.lastError = 'Telegram question delivery failed'
        }
      }
    })
  }

  private extractThreadId(notification: { method: string; params: unknown }): string {
    const params = asRecord(notification.params)
    if (!params) return ''
    const directThreadId = typeof params.threadId === 'string' ? params.threadId : ''
    if (directThreadId) return directThreadId
    const turn = asRecord(params.turn)
    const turnThreadId = typeof turn?.threadId === 'string' ? turn.threadId : ''
    return turnThreadId
  }

  private extractTurnId(notification: { method: string; params: unknown }): string {
    const params = asRecord(notification.params)
    if (!params) return ''
    const directTurnId = typeof params.turnId === 'string' ? params.turnId : ''
    if (directTurnId) return directTurnId
    const turn = asRecord(params.turn)
    const turnId = typeof turn?.id === 'string' ? turn.id : ''
    return turnId
  }

  private handleNotification(notification: { method: string; params: unknown }): void {
    if (notification.method === 'server/request' || notification.method === 'server/request/resolved') {
      const params = asRecord(notification.params)
      if (params?.method !== 'codexui/asyncQuestions' || typeof params.id !== 'number') return
      if (notification.method === 'server/request/resolved') {
        this.questions?.close(params.id)
      } else {
        const request = this.pendingQuestions?.().find(row => row.id === params.id)
        const delivery = request && this.deliveryByThreadId.get(request.params.threadId)
        if (request && delivery) this.enqueueQuestion(request, delivery)
      }
      return
    }
    if (notification.method === 'thread/name/updated') {
      const title = asRecord(notification.params)?.threadName
      this.updateThreadTitle(this.extractThreadId(notification), typeof title === 'string' ? title : '')
      return
    }
    const progress = notification.method === 'item/completed'
    if (!this.active || (progress && !this.sendProgress)) return
    if (!progress && notification.method !== 'turn/completed') return
    const threadId = this.extractThreadId(notification)
    const delivery = this.deliveryByThreadId.get(threadId)
    if (!delivery) return

    const turnId = this.extractTurnId(notification)
    if (turnId && delivery.completedTurnId === turnId) return
    const params = asRecord(notification.params)
    if (progress) {
      const item = asRecord(params?.item)
      if (!turnId || item?.delivery === 'async' || typeof item?.id !== 'string' || !item.id) return
      const message = progressMessage(item)
      if (!message) return
      if (delivery.progressTurnId !== turnId) {
        delivery.progressTurnId = turnId
        delivery.progressIds.clear()
      }
      if (delivery.progressIds.has(item.id)) return
      delivery.progressIds.add(item.id)
      this.enqueueDelivery(threadId, delivery, message)
    } else {
      delivery.completedTurnId = turnId
      delivery.progressIds.clear()
      const turn = asRecord(params?.turn)
      const voice = turnId && !turn?.error && (!turn?.status || turn.status === 'completed') ? this.voice : undefined
      this.enqueueDelivery(threadId, delivery, { kind: 'final', text: finalReply(turn), turnId, voice })
    }
  }

  forwardWebMessage(threadId: string, text: string): void {
    const delivery = this.deliveryByThreadId.get(threadId)
    if (!this.active || !delivery || !text.trim()) return
    this.enqueueDelivery(threadId, delivery, { kind: 'user', text: text.trim() })
  }

  private enqueueDelivery(threadId: string, delivery: ThreadDelivery, message: ThreadMessage): void {
    const { kind } = message
    const progress = kind === 'progress' || kind === 'preview'
    const user = kind === 'user'
    // Snapshot recipients at event time. Serialize complete messages (including
    // chunks) so a slow progress send cannot arrive after the final answer.
    const chatIds = [...delivery.chats].map(id => ({ id, binding: this.bindings.get(id) }))
    const token = this.token
    const enabled = () => this.active && this.token === token && (!progress || this.sendProgress)
    delivery.pending = delivery.pending.then(async () => {
      const hasRecipient = () => enabled() && chatIds.some(({ id }) => delivery.chats.has(id))
      if (!hasRecipient()) return
      let reply = kind === 'preview' ? '' : message.text
      if (kind === 'final' && !reply) {
        reply = await this.readAssistantReply(threadId, message.turnId)
        if (!reply) {
          delivery.title = undefined
          return
        }
      }
      // Share a single lookup across recipients and chunks, then refresh next turn.
      if ((user || this.sendProgress) && !delivery.title) {
        const title = await this.resolveThreadTitle(threadId)
        delivery.title ??= title
      }
      const header = (user || this.sendProgress) && delivery.title ? { title: delivery.title, progress, user } : undefined
      if (kind === 'final') delivery.title = undefined
      if (!hasRecipient()) return
      const preview = kind === 'preview' ? await loadTelegramPreview(message.path) : null
      if (kind === 'preview' && !preview) reply = '[Image unavailable]'
      const parts = user || kind === 'preview' ? [] : splitTelegramReplyImages(reply)
      const cache: TelegramImageCache = new Map()
      const media = parts.some(part => part.type === 'image') ? { parts, cache } : undefined
      const post = kind === 'final' ? await richReply(
        parts, header ? `${MESSAGE_MARKERS.final} <b>${escapeHtml(header.title)}</b>` : '', cache, hasRecipient,
      ) : null
      const recipients = []
      for (const { id: chatId, binding } of chatIds) {
        const canSend = () => enabled() && delivery.chats.has(chatId) && this.bindings.get(chatId) === binding
        if (!canSend()) continue
        try {
          if (preview) {
            await this.sendImageRequest(chatId, preview, '', { header, canSend })
            continue
          }
          let replyTo = 0
          const sent = (result: unknown) => {
            const id = asRecord(result)?.message_id
            if (typeof id === 'number' && id > 0) replyTo = id
          }
          if (!post || !await sendRichMessage(this.apiUrl('sendRichMessage'), chatId, post, sent)) {
            await this.sendTelegramMessage(chatId, reply, { canSend, header, media, sent })
          }
          if (replyTo) recipients.push({ chatId, replyTo, current: canSend })
        } catch {
          // A failed chat must not block other recipients or the final answer.
          this.lastError = 'Telegram message delivery failed'
        }
      }
      if (kind === 'final' && message.voice && this.voice === message.voice && hasRecipient()) {
        message.voice.enqueue(JSON.stringify([threadId, message.turnId]), reply, recipients)
      }
    }).catch(() => {
      this.lastError = 'Failed to read the completed reply'
    })
  }

  private async readAssistantReply(threadId: string, turnId: string): Promise<string> {
    const response = asRecord(await this.appServer.rpc('thread/read', { threadId, includeTurns: true }))
    const thread = asRecord(response?.thread)
    const turns = Array.isArray(thread?.turns) ? thread.turns : []
    for (let index = turns.length - 1; index >= 0; index -= 1) {
      const turn = asRecord(turns[index])
      if (!turnId || turn?.id === turnId) return finalReply(turn)
    }
    return ''
  }

  private async sendThreadHistory(chatId: number, threadId: string): Promise<void> {
    const token = this.token
    const canSend = () => this.active && token === this.token && this.threadIdByChatId.get(chatId) === threadId
    const response = asRecord(await this.appServer.rpc('thread/read', { threadId, includeTurns: true }))
    const thread = asRecord(response?.thread)
    const turns = Array.isArray(thread?.turns) ? thread.turns : []
    if (!canSend()) return
    const historyRows: { marker: string; text: string }[] = []

    for (const turn of turns) {
      const turnRecord = asRecord(turn)
      const items = Array.isArray(turnRecord?.items) ? turnRecord.items : []
      for (const item of items) {
        const itemRecord = asRecord(item)
        if (itemRecord?.type === 'userMessage') {
          const content = Array.isArray(itemRecord.content) ? itemRecord.content : []
          for (const block of content) {
            const blockRecord = asRecord(block)
            if (blockRecord?.type === 'text' && typeof blockRecord.text === 'string' && blockRecord.text.trim()) {
              historyRows.push({ marker: MESSAGE_MARKERS.user, text: blockRecord.text.trim() })
            }
          }
        }
        if (itemRecord?.type === 'agentMessage') {
          const text = visibleAgentText(itemRecord)
          if (!text) continue
          const question = itemRecord.delivery === 'async'
            && Array.isArray(itemRecord.questions) && itemRecord.questions.length > 0
          const marker = question ? '❓' : MESSAGE_MARKERS[isProgressPhase(itemRecord.phase) ? 'progress' : 'final']
          historyRows.push({ marker, text })
        }
      }
    }

    if (historyRows.length === 0) {
      return this.sendTelegramMessage(chatId, 'Thread has no message history yet.')
    }

    // Fit one Telegram message without splitting a marker from its text.
    const heading = 'Recent history:\n\n'
    let remaining = TELEGRAM_MESSAGE_MAX_LENGTH - heading.length
    const rows: HistoryRow[] = []
    for (const { marker, text } of historyRows.slice(-12).reverse()) {
      const available = remaining - marker.length - 1
      if (available < 2) break
      const clipped = text.length > available
      const body = clipped ? text.slice(1 - available).replace(/^[\uDC00-\uDFFF]/u, '') : text
      const prefix = marker + (clipped ? ' …' : ' ')
      rows.unshift({ prefix, body, user: marker === MESSAGE_MARKERS.user })
      remaining -= prefix.length + body.length + 2
    }
    if (await sendRichMessage(this.apiUrl('sendRichMessage'), chatId, richHistory(heading, rows))) return
    if (!canSend()) return
    // Render before adding markers so a leading heading still starts a line.
    await this.sendFormattedMessage(chatId, plain => heading + rows.map(({ prefix, body, user }) => {
      if (user) return prefix + (plain ? body : escapeHtml(body))
      return prefix + renderTelegramMarkdown(body, { plain })
    }).join('\n\n'), undefined, canSend)
  }
}
