export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'url'; value: string; href: string }
  | { kind: 'file'; value: string; path: string; displayPath: string; downloadName: string }

const marks = { '**': 'bold', '*': 'italic', '~~': 'strikethrough', '***': 'boldItalic' } as const
type Marker = keyof typeof marks
type Mark = typeof marks[Marker]
export type InlineSegment = InlineToken | { [K in Mark]: { kind: K; children: InlineSegment[] } }[Mark]

// Resolve emphasis once, after links and inline code have been tokenized.
// Keep pending markers literal while an answer is still streaming.
export function applyInlineMarkdownMarkers(tokens: InlineToken[]): InlineSegment[] {
  const output: InlineSegment[] = []
  const open: Array<{ marker: Marker; index: number }> = []
  for (const token of tokens) {
    if (token.kind !== 'text' || !/[*~]/u.test(token.value)) {
      output.push(token)
      continue
    }
    const text = token.value
    let start = 0
    for (const match of text.matchAll(/(?<!\\)(?:\*{1,3}|~~)/gu)) {
      const index = match.index!
      const marker = match[0] as Marker
      if (index > start) output.push({ kind: 'text', value: text.slice(start, index) })
      start = index + marker.length
      const top = open[open.length - 1]
      if (top?.marker === marker && output.length > top.index + 1 && !/\s/u.test(text[index - 1] ?? '')) {
        const children = output.splice(top.index + 1)
        output[top.index] = { kind: marks[marker], children }
        open.pop()
      } else {
        if (!/\s/u.test(text[start] ?? '') && !open.some(entry => entry.marker === marker)) {
          open.push({ marker, index: output.length })
        }
        output.push({ kind: 'text', value: marker })
      }
    }
    if (start < text.length) output.push({ kind: 'text', value: text.slice(start) })
  }
  return output
}
