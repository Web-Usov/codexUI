import { applyInlineMarkdownMarkers, type InlineSegment, type InlineToken } from '../utils/inlineEmphasis.js'

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Protect code and link destinations before resolving emphasis, just as in WebUI.
function tokenize(line: string): InlineToken[] {
  const tokens: InlineToken[] = []
  function prose(value: string) {
    if (!value) return
    // Keep support for _italic_ and __bold__ without changing snake_case identifiers.
    const normalized = value.replace(/(?<![\p{L}\p{N}_])(__?)(?!\s)([^_]+?)(?<!\s)\1(?![\p{L}\p{N}_])/gu,
      (_, mark: string, text: string) => '*'.repeat(mark.length) + text + '*'.repeat(mark.length))
    tokens.push({ kind: 'text', value: normalized })
  }
  let cursor = 0
  for (const match of line.matchAll(/`([^`]+)`|\[([^\[\]]+)\]\((https?:\/\/[^\s)"<>]+)\)/gu)) {
    prose(line.slice(cursor, match.index))
    if (match[1]) tokens.push({ kind: 'code', value: match[1] })
    else tokens.push({ kind: 'url', value: match[2], href: match[3] })
    cursor = match.index! + match[0].length
  }
  prose(line.slice(cursor))
  return tokens
}

// Telegram does not allow formatting entities to overlap code. Only our own
// tags can occur here, since text and code have already been escaped.
function wrap(html: string, tag: string): string {
  return html.split(/(<code>[^<]*<\/code>)/gu).map((part, i) =>
    i % 2 || !part.trim() ? part : `<${tag}>${part}</${tag}>`
  ).join('')
}

export function renderTelegramMarkdown(markdown: string, { progress = false, plain = false, rich = false } = {}): string {
  const literal = plain ? (value: string) => value : escapeHtml
  function render(segment: InlineSegment): string {
    if (segment.kind === 'code') return plain ? segment.value : `<code>${escapeHtml(segment.value)}</code>`
    if (segment.kind === 'url') {
      return plain ? `${segment.value} (${segment.href})` : `<a href="${escapeHtml(segment.href)}">${escapeHtml(segment.value)}</a>`
    }
    if ('value' in segment) return literal(segment.value)
    const inner = segment.children.map(render).join('')
    if (plain) return inner
    if (segment.kind === 'strikethrough') return wrap(inner, 's')
    const bold = segment.kind === 'italic' ? inner : wrap(inner, 'b')
    return progress || segment.kind === 'bold' ? bold : wrap(bold, 'i')
  }

  function renderLine(line: string): string {
    if (!line) return ''
    if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/u.test(line)) return rich ? '<hr/>' : '───'
    const title = /^ {0,3}(#{1,6})[ \t]+(.+)$/u.exec(line)
    let body = applyInlineMarkdownMarkers(tokenize(title?.[2] ?? line)).map(render).join('')
    if (plain) return body
    if (rich) {
      const tag = title ? `h${title[1].length}` : 'p'
      return `<${tag}>${body}</${tag}>`
    }
    if (title) body = wrap(body.replace(/<\/?b>/gu, ''), 'b')
    return progress ? wrap(body, 'i') : body
  }

  const parts: string[] = []
  const text = markdown.replace(/\r\n/g, '\n')
  let cursor = 0
  for (const match of text.matchAll(/```([a-zA-Z0-9_-]+)?\n([\s\S]*?)```/gu)) {
    parts.push(text.slice(cursor, match.index).split('\n').map(renderLine).join('\n'))
    const code = literal(match[2].replace(/\n+$/u, ''))
    const lang = match[1]
    if (plain) parts.push(code)
    else if (lang) parts.push(`<pre><code class="language-${lang}">${code}</code></pre>`)
    else parts.push(`<pre>${code}</pre>`)
    cursor = match.index! + match[0].length
  }
  parts.push(text.slice(cursor).split('\n').map(renderLine).join('\n'))
  return parts.join('')
}
