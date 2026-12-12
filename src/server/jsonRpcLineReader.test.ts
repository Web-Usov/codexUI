import { describe, expect, it } from 'vitest'
import { createJsonRpcLineReader } from './jsonRpcLineReader.js'

describe('createJsonRpcLineReader', () => {
  it('emits complete lines in order, including when CRLF crosses chunk boundaries', () => {
    const lines: string[] = []
    const read = createJsonRpcLineReader((line) => lines.push(line))

    read(' \n  {"id":1,"result":"🪴"}\r')
    expect(lines).toEqual([])
    read('\n\r\n{"id":2}\n{"id":')
    expect(lines).toEqual(['{"id":1,"result":"🪴"}', '{"id":2}'])
    read('3}\n')
    expect(lines).toEqual(['{"id":1,"result":"🪴"}', '{"id":2}', '{"id":3}'])
  })

  it('assembles a large RPC frame split across many chunks without losing the next frame', () => {
    const lines: string[] = []
    const read = createJsonRpcLineReader((line) => lines.push(line))
    const part = 'x'.repeat(16 * 1024)
    const chunks = 1024

    read('{"id":4,"result":"')
    for (let i = 0; i < chunks; i += 1) read(part)
    read('"}')
    expect(lines).toEqual([])

    read('\n{"id":5}\n')
    expect(lines).toHaveLength(2)
    const large = JSON.parse(lines[0]) as { id: number; result: string }
    expect(large.id).toBe(4)
    expect(large.result).toHaveLength(part.length * chunks)
    expect(large.result.endsWith(part)).toBe(true)
    expect(lines[1]).toBe('{"id":5}')
  })

  it('keeps unfinished frames isolated between child readers', () => {
    const lines: string[] = []
    const readFirst = createJsonRpcLineReader((line) => lines.push(line))
    const readSecond = createJsonRpcLineReader((line) => lines.push(line))

    readFirst('{"id":1')
    readSecond('{"id":2}\n')
    expect(lines).toEqual(['{"id":2}'])
  })
})
