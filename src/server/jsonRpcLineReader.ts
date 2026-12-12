export function createJsonRpcLineReader(onLine: (line: string) => void): (chunk: string) => void {
  let fragments: string[] = []

  return (chunk) => {
    let start = 0
    let end: number
    while ((end = chunk.indexOf('\n', start)) !== -1) {
      let line = chunk.slice(start, end)
      if (fragments.length > 0) {
        fragments.push(line)
        line = fragments.join('')
        fragments = []
      }

      const trimmed = line.trim()
      if (trimmed.length > 0) onLine(trimmed)
      start = end + 1
    }

    // Only scan new bytes for a newline; joining a partial frame here would
    // repeatedly rescan the same prefix of a large app-server response.
    if (start < chunk.length) fragments.push(chunk.slice(start))
  }
}
