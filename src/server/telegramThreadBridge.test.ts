import { afterEach, expect, it, vi } from 'vitest'
import { TelegramThreadBridge } from './telegramThreadBridge'

type Notification = { method: string; params: unknown }
type Message = { chat_id: number; text: string }

function setup(readThreadTitle: (threadId: string) => Promise<string> = async () => 'Дом') {
  let notify!: (value: Notification) => void
  let receive!: (updates: unknown[]) => void
  const rpc = vi.fn().mockResolvedValue({ thread: { turns: [] } })
  const send = vi.fn(async (_message: Message) => Response.json({ ok: true }))
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
  vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', '42')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/getUpdates')) return new Promise<Response>(resolve => {
      receive = updates => resolve(Response.json({ ok: true, result: updates }))
    })
    if (url.endsWith('/sendMessage')) {
      const message = JSON.parse(String(init.body))
      if (message.text !== 'Codex thread bridge went online.') return send(message)
    }
    return Response.json({ ok: true })
  })
  const bridge = new TelegramThreadBridge({
    rpc,
    onNotification(listener) {
      notify = listener
      return () => {}
    },
  }, { readThreadTitle })
  bridge.connectThread('one', 42)
  const item = (value: unknown, threadId = 'one', turnId = 't') =>
    notify({ method: 'item/completed', params: { threadId, turnId, item: value } })
  const complete = (items: unknown[], id = 't') =>
    notify({ method: 'turn/completed', params: { threadId: 'one', turn: { id, items } } })
  const messages = () => send.mock.calls.map(([message]) => [message.chat_id, message.text])
  return { bridge, notify, item, complete, send, messages, rpc, receive }
}

const update = { type: 'agentMessage', id: 'a', phase: 'commentary', text: 'Checking' }
const partial = { ...update, id: 'b', phase: 'partial_answer', text: 'First result' }
const final = { ...update, id: 'c', phase: 'final_answer', text: 'Done' }
const markedUpdate = '🟡 <b>Дом</b>\n<i>Checking</i>'
const markedPartial = '🟡 <b>Дом</b>\n<i>First result</i>'
const markedFinal = '🟢 <b>Дом</b>\nDone'
const flush = () => new Promise(resolve => setImmediate(resolve))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('defaults to final only and supports legacy unphased replies', async () => {
  const { item, complete, messages, rpc } = setup()
  item(update)
  item(final)
  complete([update, final])
  complete([{ type: 'agentMessage', text: 'Legacy' }], 'next')
  await flush()
  expect(messages()).toEqual([[42, 'Done'], [42, 'Legacy']])
  expect(rpc).not.toHaveBeenCalled()
})

it('sends only visible completed progress to mapped chats, before completion and once per item', async () => {
  const { bridge, notify, item, complete, messages, rpc } = setup()
  bridge.configureProgress(true)
  bridge.connectThread('one', 43)
  bridge.connectThread('two', 44)
  notify({ method: 'item/agentMessage/delta', params: { threadId: 'one', turnId: 't', delta: 'Ch' } })
  item(update, 'unmapped')
  for (const type of ['reasoning', 'commandExecution', 'userMessage']) item({ ...update, type })
  item({ ...update, phase: null })
  item({ ...update, moderation: { display: { mode: 'hide' } } })
  item({ ...update, text: ' ' })
  await flush()
  expect(messages()).toEqual([])
  item(update)
  item(update)
  item(partial)
  item(final)
  await flush()
  expect(messages()).toEqual([[42, markedUpdate], [43, markedUpdate], [42, markedPartial], [43, markedPartial]])
  complete([final])
  complete([final])
  item(partial)
  await flush()
  expect(messages().slice(4)).toEqual([[42, markedFinal], [43, markedFinal]])
  expect(rpc).not.toHaveBeenCalled()
})

it('does not let a slow or failed progress send overtake or suppress the final answer', async () => {
  const { bridge, item, complete, send, messages } = setup()
  bridge.configureProgress(true)
  let release!: () => void
  send.mockImplementationOnce(() => new Promise(resolve => {
    release = () => resolve(Response.json({ ok: false }))
  })).mockRejectedValueOnce(new Error('delivery failed'))
  item(update)
  complete([final])
  await flush()
  expect(messages()).toEqual([[42, markedUpdate]])
  release()
  await flush()
  expect(messages().at(-1)).toEqual([42, markedFinal])
})

it('rechecks the setting and recipients before sending queued messages', async () => {
  const { bridge, item, complete, messages } = setup()
  bridge.configureProgress(true)
  item(update)
  complete([final])
  bridge.configureProgress(false)
  bridge.connectThread('one', 43)
  await flush()
  expect(messages()).toEqual([[42, 'Done']])
  bridge.configureProgress(true)
  item(update, 'one', 'next')
  bridge.connectThread('two', 42)
  await flush()
  expect(messages().slice(1)).toEqual([[43, markedUpdate]])
})

it('looks up only the completed turn and never repeats commentary or a previous answer after cancellation', async () => {
  const { bridge, item, complete, messages, rpc } = setup()
  bridge.configureProgress(true)
  rpc.mockResolvedValue({ thread: { turns: [
    { id: 'previous', items: [final] },
    { id: 't', items: [update] },
    { id: 'later', items: [{ ...final, text: 'Next answer' }] },
  ] } })
  item(update)
  complete([])
  complete([], 'missing')
  complete([], 'previous')
  await flush()
  expect(messages()).toEqual([[42, markedUpdate], [42, markedFinal]])
})

it('stops a multipart progress message on remap without sending the remaining chunks to the new thread', async () => {
  const { bridge, item, complete, send, messages } = setup()
  bridge.configureProgress(true)
  send.mockImplementationOnce(async () => {
    bridge.connectThread('two', 42)
    return Response.json({ ok: true })
  })
  item({ ...update, text: 'a'.repeat(3600) })
  complete([final])
  await flush()
  expect(messages()).toEqual([[42, '🟡 <b>Дом</b>\n<i>' + 'a'.repeat(3500) + '</i>']])
})

it('italicizes progress prose while preserving links and code, and leaves final Markdown intact', async () => {
  const { bridge, item, complete, messages } = setup()
  bridge.configureProgress(true)
  item({ ...update, text: 'Смотрю [PR](https://example.org/1) и `a_b_c`\n```js\na < b\n```' })
  complete([{ ...final, text: '**Готово** & проверено' }])
  await flush()
  expect(messages()).toEqual([
    [42, '🟡 <b>Дом</b>\n<i>Смотрю <a href="https://example.org/1">PR</a> и </i><code>a_b_c</code>\n<pre><code class="language-js">a &lt; b</code></pre>'],
    [42, '🟢 <b>Дом</b>\n<b>Готово</b> &amp; проверено'],
  ])
})

it('preserves both indicators if Telegram rejects HTML and needs plain text', async () => {
  const { bridge, item, complete, send } = setup()
  bridge.configureProgress(true)
  send.mockImplementation(async message => Response.json({ ok: !('parse_mode' in message) }))
  item(update)
  complete([final])
  await flush()
  expect(send.mock.calls.map(([message]) => message)).toEqual([
    { chat_id: 42, text: markedUpdate, parse_mode: 'HTML' },
    { chat_id: 42, text: '🟡 Дом\nChecking' },
    { chat_id: 42, text: markedFinal, parse_mode: 'HTML' },
    { chat_id: 42, text: '🟢 Дом\nDone' },
  ])
})

it('includes the thread title on every Telegram chunk', async () => {
  const { bridge, item, complete, messages } = setup()
  bridge.configureProgress(true)
  const first = 'a'.repeat(3500)
  item({ ...update, text: first + 'b' })
  complete([{ ...final, text: first + 'c' }])
  await flush()
  expect(messages()).toEqual([
    [42, '🟡 <b>Дом</b>\n<i>' + first + '</i>'], [42, '🟡 <b>Дом</b>\n<i>b</i>'],
    [42, '🟢 <b>Дом</b>\n' + first], [42, '🟢 <b>Дом</b>\nc'],
  ])
})

it('resolves the title once for all recipients, escapes it and picks up a rename mid-turn', async () => {
  const title = vi.fn(async () => '  A < B\n & C ')
  const { bridge, notify, item, complete, messages } = setup(title)
  bridge.configureProgress(true)
  bridge.connectThread('one', 43)
  item(update)
  item(partial)
  await flush()
  expect(title).toHaveBeenCalledExactlyOnceWith('one')
  expect(messages()[0]).toEqual([42, '🟡 <b>A &lt; B &amp; C</b>\n<i>Checking</i>'])
  expect(messages()[3]).toEqual([43, '🟡 <b>A &lt; B &amp; C</b>\n<i>First result</i>'])
  notify({ method: 'thread/name/updated', params: { threadId: 'one', threadName: 'Новый чат' } })
  complete([final])
  await flush()
  expect(messages().slice(4)).toEqual([
    [42, '🟢 <b>Новый чат</b>\nDone'], [43, '🟢 <b>Новый чат</b>\nDone'],
  ])
})

it('does not request titles in final-only mode and still delivers replies when title lookup fails', async () => {
  const title = vi.fn().mockRejectedValue(new Error('unavailable'))
  const { bridge, complete, messages } = setup(title)
  complete([final])
  await flush()
  expect(title).not.toHaveBeenCalled()
  bridge.configureProgress(true)
  complete([final], 'next')
  await flush()
  expect(messages()).toEqual([[42, 'Done'], [42, '🟢 <b>Без названия</b>\nDone']])
})

it('bounds the time spent waiting for a title and keeps the final answer in order', async () => {
  vi.useFakeTimers()
  try {
    const title = vi.fn(() => new Promise<string>(() => {}))
    const { bridge, item, complete, messages } = setup(title)
    bridge.configureProgress(true)
    item(update)
    complete([final])
    await vi.advanceTimersByTimeAsync(2100)
    expect(title).toHaveBeenCalledTimes(1)
    expect(messages()).toEqual([
      [42, '🟡 <b>Без названия</b>\n<i>Checking</i>'],
      [42, '🟢 <b>Без названия</b>\nDone'],
    ])
  } finally {
    vi.useRealTimers()
  }
})

it('serializes literal WebUI text before the reply, regardless of progress, without echoing user events', async () => {
  const { bridge, item, complete, messages } = setup()
  bridge.forwardWebMessage('another', 'unmapped')
  bridge.forwardWebMessage('one', '**Привет** <ui>')
  item({ type: 'userMessage', text: 'Telegram' })
  complete([final])
  await flush()
  expect(messages()).toEqual([[42, '🔵 <b>Дом</b>\n**Привет** &lt;ui&gt;'], [42, 'Done']])
})

it('does not send an asynchronous question as the final answer on cancellation', async () => {
  const { item, complete, messages } = setup()
  const question = { ...final, delivery: 'async', questions: [{ title: 'Pick one' }] }
  item(question)
  complete([question])
  await flush()
  expect(messages()).toEqual([])
})

const historyCommand = { message: { from: { id: 42 }, chat: { id: 42 }, text: '/history' } }

it('uses the same icons in the thread picker history and /history, even with live progress off', async () => {
  const { receive, messages, rpc } = setup()
  const chat = { id: 42 }
  rpc.mockResolvedValue({ thread: { turns: [
    { items: [{ type: 'agentMessage', text: 'Legacy' }] },
    { items: [
      { type: 'userMessage', content: [{ type: 'text', text: 'User: literal <text>' }] },
      update, partial,
      { ...final, delivery: 'async', questions: [{ title: 'Choose' }], text: 'Choose' },
      { ...final, moderation: { display: { mode: 'hide' } } },
      { type: 'commandExecution', text: 'tool output' },
      { ...final, text: '**Done**' },
    ] },
  ] } })
  receive([
    { callback_query: { id: 'selection', from: chat, message: { chat }, data: 'thread:saved' } },
    historyCommand,
  ])
  await flush()
  const expected = [
    'Recent history:', '🟢 Legacy', '🔵 User: literal &lt;text&gt;', '🟡 Checking',
    '🟡 First result', '❓ Choose', '🟢 <b>Done</b>',
  ].join('\n\n')
  expect(messages()).toEqual([[42, 'Connected to thread: saved'], [42, expected], [42, expected]])
  expect(rpc.mock.calls).toEqual(Array(2).fill(['thread/read', { threadId: 'saved', includeTurns: true }]))
})

it('preserves the history marker when the first row is clipped and HTML falls back to plain text', async () => {
  const { receive, send, rpc } = setup()
  const items = [{ ...update, text: '🧪'.repeat(2000) + 'x' }, final]
  rpc.mockResolvedValue({ thread: { turns: [{ items }] } })
  send.mockRejectedValueOnce(new Error('HTML rejected'))
  receive([historyCommand])
  await flush()
  const texts = send.mock.calls.map(([message]) => message.text)
  expect(texts).toHaveLength(2)
  expect(texts[0]).toBe(texts[1])
  expect(texts[1].length).toBeLessThanOrEqual(3500)
  expect(texts[1]).toMatch(/^Recent history:\n\n🟡 …🧪/u)
  expect(texts.at(-1)).toMatch(/🟢 Done$/)
})

it('keeps only the latest twelve history rows and handles an empty thread', async () => {
  const { receive, messages, rpc } = setup()
  const items = Array.from({ length: 13 }, (_, i) => ({ ...final, text: String(i) }))
  rpc.mockResolvedValueOnce({ thread: { turns: [{ items }] } })
  receive([historyCommand, historyCommand])
  await flush()
  const rows = items.slice(1).map(item => '🟢 ' + item.text)
  expect(messages()).toEqual([
    [42, ['Recent history:', ...rows].join('\n\n')],
    [42, 'Thread has no message history yet.'],
  ])
})
