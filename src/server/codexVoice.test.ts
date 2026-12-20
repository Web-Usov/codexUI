import { afterEach, describe, expect, it, vi } from 'vitest'
import { codexVoiceReply, parseSpeech, prepareSpruce, sameSpeech, speechInput, voiceOgg } from './codexVoice'
import { technicalText } from './technicalTasks'

it('strips code, media and links, preserving the result and question at the end', () => {
  const input = 'Ready [report](https://example.test)\n~~~sh\necho foo\n~~~\n![shot](/tmp/shot.png)\n' +
    'See ' + '\x60code\x60' + ' and https://example.test/secret\nProceed?\n<oai-mem-citation>file</oai-mem-citation>'
  expect(speechInput(input).replace(/\s+/g, ' ')).toBe('Ready report See and Proceed?')
  const long = speechInput('Начало.' + 'x'.repeat(25000) + ' Проверка не завершена.')
  expect(long.length).toBeLessThan(16100)
  expect(long).toMatch(/^Начало\.[\s\S]*Проверка не завершена\.$/u)
  expect(parseSpeech('{"speech":"  Привет!  "}')).toBe('Привет!')
  for (const speech of ['https://example.com', 'x'.repeat(601), null, 2]) {
    expect(parseSpeech(JSON.stringify({ speech }))).toBe('')
  }
})

it('does not create sessions for image-only input or send the reply to an API-key account', async () => {
  const worker = { rpc: vi.fn().mockResolvedValue({ account: { type: 'apiKey' } }), dispose: vi.fn(), onNotification: vi.fn() }
  const create = vi.fn(() => worker)
  const signal = new AbortController().signal
  expect(await codexVoiceReply('![chart](/tmp/report.png)', signal, create, '/tmp/unused')).toBeNull()
  expect(create).not.toHaveBeenCalled()
  await expect(codexVoiceReply('test', signal, create, '/tmp/unused')).rejects.toThrow('ChatGPT')
  expect(worker.rpc).toHaveBeenCalledExactlyOnceWith('account/read', { refreshToken: false })
  expect(worker.dispose).toHaveBeenCalledOnce()
})

it('requests a structured summary in an ephemeral tool-free thread', async () => {
  let notify!: (value: { method: string; params: unknown }) => void
  const rpc = vi.fn(async (method: string, _params: unknown) => {
    if (method === 'model/list') return { data: [] }
    if (method === 'thread/start') return { thread: { id: 'speech' } }
    notify({ method: 'item/completed', params: { threadId: 'speech', item: { type: 'agentMessage', text: '{"speech":"OK"}' } } })
    notify({ method: 'turn/completed', params: { threadId: 'speech', turn: { status: 'completed' } } })
  })
  const worker = { rpc, dispose: vi.fn(), onNotification: (fn: typeof notify) => { notify = fn; return vi.fn() } }
  const result = await technicalText(worker, { cwd: '/tmp', modelProvider: 'openai', model: 'small',
    instructions: 'Summarize', field: 'speech', message: 'A final answer', cancelled: () => false })
  expect(parseSpeech(result)).toBe('OK')
  expect(rpc.mock.calls[1][1]).toMatchObject({ model: 'small', ephemeral: true, sandbox: 'read-only',
    config: { 'features.shell_tool': false, 'features.memories': false, mcp_servers: {}, web_search: 'disabled' } })
  expect(rpc.mock.calls[2][1]).toMatchObject({ outputSchema: { required: ['speech'] } })
})

it('ignores silent tracks, orders RTP across wraparound and writes complete Ogg Opus headers', async () => {
  const packets = Array.from({ length: 25 }, (_, i) => ({
    timestamp: (0xffffe000 + i * 960) >>> 0, payload: Buffer.from([248, 255, 254]),
  }))
  await expect(voiceOgg(packets)).rejects.toThrow('Invalid voice')
  for (const p of packets.slice(1)) p.payload = Buffer.from([248, 1, 2, 3, 4])
  const audio = await voiceOgg(packets.reverse())
  expect(audio.subarray(0, 4).toString()).toBe('OggS')
  expect(audio.indexOf('OpusHead')).toBe(28)
  expect(audio.indexOf('OpusTags')).toBeGreaterThan(28)
  const end = audio.lastIndexOf('OggS')
  expect(audio[end + 5] & 4).toBe(4)
  expect(Number(audio.readBigUInt64LE(end + 6))).toBe(25 * 960)
})

it('checks the actual transcript against the requested note without punctuation differences', () => {
  expect(sameSpeech('Ещё не готово!', 'Еще не готово.')).toBe(true)
  expect(sameSpeech('Ещё не готово!', 'Готово!')).toBe(false)
  expect(sameSpeech('All checks passed. Wait for rollout.', 'All checks passed.')).toBe(false)
})

it('does not change account settings or generate speech with another selected voice', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ account: { type: 'chatgpt' } }).mockResolvedValueOnce({ selected: 'juniper' })
  const worker = { rpc, dispose: vi.fn(), onNotification: vi.fn() }
  await expect(codexVoiceReply('hello', new AbortController().signal, () => worker, '/tmp/unused')).rejects.toThrow('Spruce')
  expect(rpc.mock.calls.map(([method]) => method)).toEqual(['account/read', 'account/voiceSettings/read'])
  expect(worker.dispose).toHaveBeenCalledOnce()
})

describe('fixed Telegram voice', () => {
  afterEach(() => vi.useRealTimers())

  function setup() {
    vi.useFakeTimers()
    const send = vi.fn()
    const ready = vi.fn()
    const fail = vi.fn()
    const gate = prepareSpruce(send, ready, fail)
    const event = (type: string, id: string, voice?: string) =>
      gate.onMessage(JSON.stringify({ type, session: { id, audio: { output: { voice } } } }))
    return { send, ready, fail, event, ...gate }
  }

  it('requests the same voice on independent calls and speaks once after each acknowledgement', () => {
    for (const id of ['call-a', 'call-b', 'call-c']) {
      const s = setup()
      s.onMessage('non-JSON')
      s.event('session.started', id)
      s.event('session.started', id)
      expect(s.send).toHaveBeenCalledOnce()
      expect(JSON.parse(s.send.mock.calls[0][0])).toEqual({ type: 'session.update', session: { audio: { output: { voice: 'orbit' } } } })
      vi.advanceTimersByTime(3000)
      expect(s.ready).not.toHaveBeenCalled()
      // The v3 acknowledgement contains only session metadata.
      s.onMessage(Buffer.from(JSON.stringify({ type: 'session.updated', session: { id } })))
      s.event('session.updated', id, 'orbit')
      vi.runAllTimers()
      expect(s.ready).toHaveBeenCalledOnce()
      expect(s.fail).not.toHaveBeenCalled()
      s.close()
    }
  })

  it.each(['error', 'timeout', 'mismatch', 'different speaker', 'cancel', 'restart'])('skips audio on %s', reason => {
    const s = setup()
    s.event('session.started', 'call')
    if (reason === 'error') s.event('error', 'call')
    if (reason === 'timeout') vi.advanceTimersByTime(5001)
    if (reason === 'mismatch') s.event('session.updated', 'wrong')
    if (reason === 'different speaker') s.event('session.updated', 'call', 'juniper')
    if (reason === 'restart') s.event('session.started', 'new')
    s.event('session.updated', 'call')
    if (reason === 'cancel') s.close()
    vi.runAllTimers()
    expect(s.ready).not.toHaveBeenCalled()
    expect(s.fail).toHaveBeenCalledTimes(reason === 'cancel' ? 0 : 1)
  })
})
