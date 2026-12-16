import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename, extname, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inferImageMimeTypeFromBytes } from './imageMimeType.js'

export type TelegramReplyPart = { type: 'text'; text: string } | { type: 'image'; alt: string; source: string }
export type TelegramOutgoingImage = { kind: 'url'; url: string } | { kind: 'file'; blob: Blob; name: string }
export type TelegramImageCache = Map<string, Promise<TelegramOutgoingImage | null>>

export function cachedTelegramImage(cache: TelegramImageCache, source: string): Promise<TelegramOutgoingImage | null> {
  let loading = cache.get(source)
  if (!loading) {
    loading = loadTelegramOutgoingImage(source)
    cache.set(source, loading)
  }
  return loading
}

export function telegramImageType(image: TelegramOutgoingImage): 'photo' | 'document' {
  const name = image.kind === 'file' ? image.name : image.url.split(/[?#]/u, 1)[0]
  return /\.(?:gif|svg)$/iu.test(name) ? 'document' : 'photo'
}
const MAX_IMAGES = 8
const MAX_PHOTO_BYTES = 10 * 1024 * 1024

// Read balanced destinations, including spaces, angle brackets and escaped parentheses.
function imageAt(text: string, start: number): { part: TelegramReplyPart | null; end: number } | null {
  const labelPattern = /!\[((?:\\.|[^\[\]\\\n]){0,8192})\]\(/uy
  labelPattern.lastIndex = start
  const label = labelPattern.exec(text)
  if (!label) return null
  let index = start + label[0].length
  const destinationStart = index
  let depth = 1
  let angle = text[index] === '<'
  for (; index < Math.min(text.length, destinationStart + 8192); index++) {
    const char = text[index]
    if (char === '\\') { index++; continue }
    if (char === '\n' || char === '\r') return { part: null, end: index + 1 }
    if (angle) { if (char === '>') angle = false; continue }
    if (char === '(') depth++
    if (char === ')') { depth--; if (depth === 0) break }
  }
  if (index >= text.length || depth !== 0) return { part: null, end: index }
  const destination = text.slice(destinationStart, index).trim()
  const target = destination.startsWith('<') ? /^<([^>]+)>(?:\s+["'][^\n]*["'])?$/u.exec(destination)?.[1]
    : destination.replace(/\s+["'][^\n]*["']$/u, '')
  if (!target) return null
  let source = target.replace(/\\([\\()])/gu, '$1')
  try {
    if (source.startsWith('file://')) source = fileURLToPath(source)
    else if (!/^https?:\/\//iu.test(source)) source = decodeURIComponent(source)
  } catch { return null }
  if (!isAbsolute(source) && !/^https?:\/\//iu.test(source)) return null
  return { part: { type: 'image', source, alt: label[1].replace(/\\([\\\[\]])/gu, '$1') }, end: index + 1 }
}

export function splitTelegramReplyImages(text: string): TelegramReplyPart[] {
  if (!text.includes('![')) return [{ type: 'text', text }]
  const parts: TelegramReplyPart[] = []
  let cursor = 0, textStart = 0, count = 0
  let fence: { char: string; length: number } | null = null
  while (cursor < text.length) {
    if (cursor === 0 || text[cursor - 1] === '\n') {
      const lineEnd = text.indexOf('\n', cursor)
      const end = lineEnd < 0 ? text.length : lineEnd
      const line = text.slice(cursor, end)
      const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)
      if (fence) {
        if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && !line.slice(marker[0].length).trim()) fence = null
        cursor = end + 1; continue
      }
      if (marker) { fence = { char: marker[1][0], length: marker[1].length }; cursor = end + 1; continue }
    }
    if (text[cursor] === '\\') { cursor += 2; continue }
    if (text[cursor] === '`') {
      let end = cursor + 1
      while (text[end] === '`') end++
      const close = text.indexOf(text.slice(cursor, end), end)
      const newline = text.indexOf('\n', end)
      cursor = close >= 0 && (newline < 0 || close < newline) ? close + end - cursor : end
      continue
    }
    if (count < MAX_IMAGES && text.startsWith('![', cursor)) {
      const image = imageAt(text, cursor)
      if (image?.part) {
        if (cursor > textStart) parts.push({ type: 'text', text: text.slice(textStart, cursor) })
        parts.push(image.part); count++; cursor = image.end; textStart = cursor; continue
      }
      if (image) { cursor = image.end; continue }
    }
    cursor++
  }
  if (textStart < text.length) parts.push({ type: 'text', text: text.slice(textStart) })
  return parts
}

export async function loadTelegramOutgoingImage(source: string): Promise<TelegramOutgoingImage | null> {
  if (/^https?:\/\//iu.test(source)) return { kind: 'url', url: source }
  return readLocalImage(source, 'reply')
}

export async function loadTelegramPreview(path: string): Promise<TelegramOutgoingImage | null> {
  if (!isAbsolute(path)) return null
  return readLocalImage(path, 'preview')
}

async function readLocalImage(source: string, usage: 'reply' | 'preview'): Promise<TelegramOutgoingImage | null> {
  const mime = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' } as Record<string, string>)[extname(source).toLowerCase()]
  const preview = usage === 'preview'
  if (!mime || (preview && mime === 'image/svg+xml')) return null
  let file
  try {
    file = await open(source, constants.O_RDONLY | constants.O_NONBLOCK | (preview ? constants.O_NOFOLLOW : 0))
    const info = await file.stat()
    if (!info.isFile() || !info.size || info.size > MAX_PHOTO_BYTES) return null
    // Read through the same descriptor, with an explicit bound even if the file grows.
    const bytes = Buffer.alloc(info.size)
    let offset = 0
    while (offset < bytes.length) {
      const result = await file.read(bytes, offset, bytes.length - offset, offset)
      if (!result.bytesRead) break
      offset += result.bytesRead
    }
    if (!offset) return null
    // A tool preview can be uploaded as a document. Only forward known raster
    // images and keep the original file name out of the Telegram request.
    if (preview && (offset !== bytes.length || inferImageMimeTypeFromBytes(bytes) !== mime)) return null
    const name = preview ? 'preview' + extname(source).toLowerCase() : basename(source)
    return { kind: 'file', name, blob: new Blob([new Uint8Array(bytes.subarray(0, offset))], { type: mime }) }
  } catch { return null }
  finally { await file?.close().catch(() => {}) }
}
