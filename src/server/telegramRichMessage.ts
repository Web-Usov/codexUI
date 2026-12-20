import { escapeHtml, renderTelegramMarkdown } from './telegramMarkdown.js'
import { cachedTelegramImage, splitTelegramReplyImages, telegramImageType, type TelegramImageCache, type TelegramReplyPart } from './telegramOutgoingImages.js'

const MAX_RICH_LENGTH = 32_768
type RichMedia = { id: string; media: { type: 'photo' | 'document'; media: string } }
type RichPost = {
  message: { markdown: string; media?: RichMedia[] } | { html: string }
  files?: { id: string; blob: Blob; name: string }[]
}

export type HistoryRow = { prefix: string; body: string; user: boolean }

// History is a preview. Never reopen paths from old turns or interpret the
// user's text as markup when a new chat connects.
export function richHistory(heading: string, rows: HistoryRow[]): RichPost {
  const blocks = rows.map(({ prefix, body, user }) => {
    if (user) return `<p>${prefix}${escapeHtml(body).replace(/\r?\n/gu, '</p><p>')}</p>`
    const text = splitTelegramReplyImages(body).map(part =>
      part.type === 'text' ? part.text : '📷 ' + part.alt
    ).join('')
    const html = renderTelegramMarkdown(text, { rich: true })
    const first = /^<(?:p|h[1-6])>/u.exec(html)
    return first ? first[0] + prefix + html.slice(first[0].length) : `<p>${prefix}</p>${html}`
  })
  // Telegram collapses whitespace between HTML blocks. Give each gap its own line.
  const separator = '\n<p>&nbsp;</p>\n'
  return { message: { html: [`<p><b>${escapeHtml(heading.trim())}</b></p>`, ...blocks].join(separator) } }
}

// Rich Markdown also understands raw HTML, including buttons and media. Keep
// those and any unconsumed image syntax literal via the escaped HTML renderer.
function richText(text: string): string {
  return /!\[|<\/?[a-z]/iu.test(text) ? renderTelegramMarkdown(text, { rich: true }) : text
}

export async function richReply(
  parts: TelegramReplyPart[], header: string, cache: TelegramImageCache, canSend: () => boolean,
): Promise<RichPost | null> {
  const blocks = header ? [`<p>${header}</p>`] : []
  const media: RichMedia[] = []
  const files: NonNullable<RichPost['files']> = []
  let length = header.length
  for (const part of parts) {
    if (part.type === 'text') {
      length += part.text.length
      if (length > MAX_RICH_LENGTH) return null
      if (part.text.trim()) blocks.push(richText(part.text.trim()))
      continue
    }
    if (!canSend()) return null
    const image = await cachedTelegramImage(cache, part.source)
    if (!image) {
      blocks.push(`<p>[Image unavailable] ${escapeHtml(part.alt || 'Image')}</p>`)
      continue
    }
    const id = 'image' + media.length
    const type = telegramImageType(image)
    if (image.kind === 'file') files.push({ id, blob: image.blob, name: image.name })
    media.push({ id, media: { type, media: image.kind === 'url' ? image.url : 'attach://' + id } })
    // In Rich Markdown the optional quoted title, not the alt text, is the caption.
    const caption = escapeHtml(part.alt).replace(/"/gu, '&quot;').replace(/\\/gu, '&#92;')
    blocks.push(`![](tg://${type}?id=${id}${caption ? ' "' + caption + '"' : ''})`)
  }
  const markdown = blocks.join('\n\n')
  if (!markdown || markdown.length > MAX_RICH_LENGTH) return null
  return { message: media.length ? { markdown, media } : { markdown }, files }
}

// A false result authorizes the legacy path. A timeout, malformed response,
// rate limit or server error is never grounds to resend a possibly delivered post.
export async function sendRichMessage(url: string, chatId: number, post: RichPost, sent?: (message: unknown) => void): Promise<boolean> {
  let body: string | FormData
  let headers: Record<string, string> | undefined
  if (post.files?.length) {
    body = new FormData()
    body.set('chat_id', String(chatId))
    body.set('rich_message', JSON.stringify(post.message))
    for (const file of post.files) body.set(file.id, file.blob, file.name)
  } else {
    headers = { 'Content-Type': 'application/json' }
    body = JSON.stringify({ chat_id: chatId, rich_message: post.message })
  }
  const response = await fetch(url, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(30_000) })
  const result: unknown = await response.json()
  if (result && typeof result === 'object' && 'ok' in result) {
    if (response.ok && result.ok === true) {
      if ('result' in result) sent?.(result.result)
      return true
    }
    const code = response.ok && 'error_code' in result ? result.error_code : response.status
    if (result.ok === false && (code === 400 || code === 404 || code === 413)) return false
  }
  throw new Error('Telegram rich message delivery failed')
}
