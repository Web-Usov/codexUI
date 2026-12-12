// Keep titles local: no second model turn, network request or provider credentials.
export function makeThreadTitle(prompt: string): string {
  const lines = prompt.slice(0, 2048).split(/\r?\n/u)
  const request = lines.findIndex(line => /^# My request for Codex:/iu.test(line))
  let fallback = ''
  for (const raw of lines.slice(request + 1)) {
    const line = raw.trim()
      .replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/u, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
      .replace(/https?:\/\/([^/\s?#]+)[^\s]*/gu, '$1')
      .replace(/`+|\*{2}|~~/gu, '')
      .replace(/\s+/gu, ' ').trim()
    if (!line) continue
    fallback ||= line
    const topic = line
      .replace(/^(?:(?:привет|здравствуй(?:те)?|слушай|давай(?:те)?|пожалуйста|можешь|можно|помоги(?:те)?(?: мне)?|hey|hello|hi|please|(?:could|can|would) you|help me)(?:[,.!?:\s]+|$))+/iu, '')
      .split(/[.!?](?:\s|$)/u, 1)[0].trim()
    if (topic) return compact(topic)
  }
  return compact(fallback)
}

function compact(topic: string): string {
  const chars = Array.from(topic)
  const short = chars.length > 56
  let text = short ? chars.slice(0, 55).join('') : topic
  if (short && chars[55] !== ' ' && text.lastIndexOf(' ') >= 30) text = text.slice(0, text.lastIndexOf(' '))
  text = text.replace(/[\s,;:!?.–—-]+$/u, '')
  return text.replace(/^\p{Ll}(?!\p{Lu})/u, first => first.toUpperCase()) + (short ? '…' : '')
}
