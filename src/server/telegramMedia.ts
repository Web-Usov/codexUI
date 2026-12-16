import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { buildTextWithAttachments } from './turnAttachments.js'

type FileInfo = {
  file_id: string
  file_size?: number
  file_name?: string
  mime_type?: string
}

export type TelegramMedia = {
  caption?: string
  document?: FileInfo
  photo?: FileInfo[]
  voice?: FileInfo
  video?: FileInfo
  audio?: FileInfo
}

const MAX_BYTES = 20 * 1024 * 1024
export class TelegramFileTooLarge extends Error {}

export function selectTelegramFile(message: TelegramMedia): FileInfo | undefined {
  return message.voice ?? message.document ?? message.photo?.at(-1) ?? message.video ?? message.audio
}

export async function downloadTelegramFile(
  file: FileInfo, token: string, getFile: (id: string) => Promise<unknown>,
): Promise<Buffer> {
  if ((file.file_size ?? 0) > MAX_BYTES) throw new TelegramFileTooLarge()
  const info = await getFile(file.file_id) as { file_path?: unknown; file_size?: number } | undefined
  if ((info?.file_size ?? 0) > MAX_BYTES) throw new TelegramFileTooLarge()
  const path = info?.file_path
  if (typeof path !== 'string' || !path.split('/').every(part => /^[\w-][\w.-]*$/.test(part))) {
    throw new Error('Invalid Telegram file path')
  }
  const response = await fetch('https://api.telegram.org/file/bot' + token + '/' + path, {
    redirect: 'error', signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok || !response.body) throw new Error('Download failed')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new TelegramFileTooLarge()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) throw new TelegramFileTooLarge()
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!size) throw new Error('Empty download')
  return Buffer.concat(chunks, size)
}

export async function telegramAttachment(
  message: TelegramMedia, file: FileInfo, data: Buffer,
): Promise<Record<string, unknown>> {
  const name = basename((file.file_name ?? '').replaceAll('\\', '/'))
    .replace(/[^\p{L}\p{N}._() -]/gu, '_').replace(/^[. ]+/, '').trim()
  const fallback = message.photo ? 'photo.jpg' : message.video ? 'video.mp4' : message.audio ? 'audio.mp3' : 'file'
  const label = name && Buffer.byteLength(name) <= 240 ? name : fallback
  const root = join(tmpdir(), 'codex-web-uploads')
  await mkdir(root, { recursive: true })
  const directory = await mkdtemp(join(root, 'f-'))
  const path = join(directory, label)
  try {
    await writeFile(path, data, { mode: 0o600, flag: 'wx' })
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
  const attachments = [{ label, path, fsPath: path }]
  const caption = message.caption?.trim() || 'Подтверди получение файла и дождись задания.'
  const input: Record<string, unknown>[] = [{ type: 'text', text: buildTextWithAttachments(caption, attachments) }]
  if (message.photo || /\.(?:jpg|jpeg|webp|png|gif)$/i.test(label)) input.push({ type: 'localImage', path })
  return { input, attachments }
}
