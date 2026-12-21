// sandbox: refers to an absolute file on this CodexUI host, not a browser
// protocol. Keep authorities and relative URLs out of this local-path alias.
export function sandboxFileUrlToPath(value: string): string | null {
  const match = /^sandbox:(\/(?!\/)[^\r\n]+)$/iu.exec(value)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    // Match the existing file:// path behavior for malformed percent escapes.
    return match[1]
  }
}
