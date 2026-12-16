import { expect, it } from 'vitest'
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { splitTelegramReplyImages, loadTelegramOutgoingImage } from './telegramOutgoingImages'

it('extracts absolute paths, spaces, parentheses, file URLs and optional titles', () => {
  const parts = splitTelegramReplyImages('Before ![One](/tmp/test (1).png) ![Two](<file:///tmp/two%20words.png> "Title") After')
  expect(parts.filter(part => part.type === 'image')).toEqual([
    { type: 'image', source: '/tmp/test (1).png', alt: 'One' },
    { type: 'image', source: '/tmp/two words.png', alt: 'Two' },
  ])
})
it('ignores fences, inline code, escaped syntax and ordinary links', () => {
  for (const text of ['```md\n![Example](/tmp/a.png)\n```', '~~~md\n![Example](/tmp/a.png)\n~~~', '`![Example](/tmp/a.png)`', '\\![Example](/tmp/a.png)', '[Example](/tmp/a.png)', '![Relative](a.png)']) {
    expect(splitTelegramReplyImages(text)).toEqual([{ type: 'text', text }])
  }
})
it('bounds media fanout and retains excess markdown as text', () => {
  const text = Array.from({ length: 20 }, (_, i) => `![${i}](/tmp/${i}.png)`).join('\n')
  const parts = splitTelegramReplyImages(text)
  expect(parts.filter(part => part.type === 'image')).toHaveLength(8)
  expect(parts.at(-1)).toMatchObject({ type: 'text' })
  expect((parts.at(-1) as { text: string }).text).toContain('![19]')
})
it('rejects unsupported, empty and oversized files without reading their content', async () => {
  const root = await mkdtemp(join(tmpdir(), 'telegram-image-size-'))
  try {
    await writeFile(join(root, 'secret.txt'), 'not an image')
    await writeFile(join(root, 'empty.png'), '')
    await truncate(join(root, 'empty.png'), 11 * 1024 * 1024)
    expect(await loadTelegramOutgoingImage(join(root, 'secret.txt'))).toBeNull()
    expect(await loadTelegramOutgoingImage(join(root, 'empty.png'))).toBeNull()
    expect(await loadTelegramOutgoingImage(root)).toBeNull()
  } finally { await rm(root, { recursive: true, force: true }) }
})
