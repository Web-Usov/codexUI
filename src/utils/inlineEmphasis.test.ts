import { expect, it } from 'vitest'
import { applyInlineMarkdownMarkers } from './inlineEmphasis'

const text = (value: string) => ({ kind: 'text' as const, value })
const link = { kind: 'url' as const, value: 'OpenClawAndroid/openclaw-android-assistant', href: 'https://github.com/OpenClawAndroid/openclaw-android-assistant' }
const code = { kind: 'code' as const, value: '**literal**' }

it('keeps the whole sentence bold across a link without swallowing punctuation', () => {
  const result = applyInlineMarkdownMarkers([text('**Актуальный репозиторий — '), link, text('.** Сейчас')])
  expect(result).toEqual([{ kind: 'bold', children: [text('Актуальный репозиторий — '), link, text('.')] }, text(' Сейчас')])
})

it('handles nested formatting, opaque code, triple markers and partial streaming text', () => {
  expect(applyInlineMarkdownMarkers([text('***'), link, text('***')])).toEqual([{ kind: 'boldItalic', children: [link] }])
  expect(applyInlineMarkdownMarkers([text('~~*до* '), code, text('~~')])).toEqual([
    { kind: 'strikethrough', children: [{ kind: 'italic', children: [text('до')] }, text(' '), code] },
  ])
  expect(applyInlineMarkdownMarkers([text('**смотри '), link])).toEqual([text('**'), text('смотри '), link])
  expect(applyInlineMarkdownMarkers([text('2 * 3 * 4')]).map(token => 'value' in token && token.value).join('')).toBe('2 * 3 * 4')
})
