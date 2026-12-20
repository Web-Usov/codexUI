import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, symlink, writeFile, rm, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TelegramThreadBridge } from './telegramThreadBridge'
import { AsyncQuestions } from './asyncQuestions'

type Notification = { method: string; params: unknown }
type Message = { chat_id: number; text: string }

function setup(readThreadTitle: (threadId: string) => Promise<string> = async () => 'Дом') {
  let notify!: (value: Notification) => void
  let receive!: (updates: unknown[]) => void
  const rpc = vi.fn().mockResolvedValue({ thread: { turns: [] } })
  const voiceReply = vi.fn(async (_text: string, _signal: AbortSignal): Promise<Buffer | null> => Buffer.from('OggS'))
  const sendVoice = vi.fn(async (_data: FormData) => Response.json({ ok: true }))
  const send = vi.fn(async (_message: Message) => Response.json({ ok: true }))
  // Exercise the existing fallback cases against a Bot API without rich messages.
  const rich = vi.fn(async (_body: string | FormData) => Response.json({ ok: false, error_code: 404 }, { status: 404 }))
  const media = vi.fn(async (_method: string, _body: string | FormData) => Response.json({ ok: true }))
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
  vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', '42')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/getUpdates')) return new Promise<Response>(resolve => {
      receive = updates => resolve(Response.json({ ok: true, result: updates }))
    })
    if (url.endsWith('/sendVoice')) return sendVoice(init.body as FormData)
    if (url.endsWith('/sendRichMessage')) return rich(init.body as string | FormData)
    if (/\/(?:sendPhoto|sendDocument)$/u.test(url)) return media(url.split('/').at(-1)!, init.body as string | FormData)
    if (url.endsWith('/sendMessage')) {
      const message = JSON.parse(String(init.body))
      if (message.text !== 'Codex thread bridge went online.') return send(message)
    }
    return Response.json({ ok: true })
  })
  const steer = vi.fn().mockResolvedValue({})
  const asyncQuestions = new AsyncQuestions(event => notify(event), steer)
  const bridge = new TelegramThreadBridge({
    rpc,
    onNotification(listener) {
      notify = listener
      return () => {}
    },
  }, { readThreadTitle, asyncQuestions, voiceReply })
  bridge.connectThread('one', 42)
  const item = (value: unknown, threadId = 'one', turnId = 't') =>
    notify({ method: 'item/completed', params: { threadId, turnId, item: value } })
  const complete = (items: unknown[], id = 't') =>
    notify({ method: 'turn/completed', params: { threadId: 'one', turn: { id, items } } })
  const messages = () => send.mock.calls.map(([message]) => [message.chat_id, message.text])
  return { bridge, notify, item, complete, send, media, rich, voiceReply, sendVoice, messages, rpc, receive: (updates: unknown[]) => receive(updates), asyncQuestions, steer }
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

async function askInTelegram(options = ['Первый', 'Второй'], secondQuestion = false) {
  const s = setup(async () => 'Дом & сад')
  let id = 100
  s.send.mockImplementation(async () => Response.json({ ok: true, result: { message_id: ++id } }))
  const questions = [{ title: 'Какой вариант?', options }]
  if (secondQuestion) questions.push({ title: 'Когда?', options: ['Сейчас'] })
  s.asyncQuestions.observe({ method: 'item/completed', params: {
    threadId: 'one', turnId: 'active', item: { type: 'agentMessage', id: 'q', delivery: 'async', questions },
  } })
  await flush()
  const [request] = s.asyncQuestions.list()
  const click = { callback_query: {
    id: 'choose', from: { id: 42 }, message: { chat: { id: 42 }, message_id: 101 }, data: 'q:' + request.id + ':0:1',
  } }
  return { ...s, click }
}

it.each([false, true])('shows an accepted choice once as a reply in the original chat (progress %s)', async progress => {
  const full = 'Совсем длинный вариант '.repeat(4) + '<42>'
  const s = await askInTelegram(['Первый', full])
  s.bridge.configureProgress(progress)
  s.bridge.connectThread('one', 43)
  await flush()
  s.receive([s.click, s.click])
  await flush()
  expect(s.steer).toHaveBeenCalledExactlyOnceWith('one', 'active', 'Какой вариант?\n' + full)
  expect(s.send.mock.calls.map(([message]) => message).filter(m => m.text.startsWith('🔵'))).toEqual([{
    chat_id: 42, parse_mode: 'HTML', text: '🔵 <b>Дом &amp; сад</b>\n' + full.replace('<42>', '&lt;42&gt;'),
    reply_parameters: { message_id: 101, allow_sending_without_reply: true },
  }])
})

it('waits for the entire form and never copies a typed Telegram reply', async () => {
  const s = await askInTelegram(undefined, true)
  s.receive([s.click])
  await flush()
  expect(s.steer).not.toHaveBeenCalled()
  expect(s.messages().map(([, text]) => String(text).slice(0, 1))).toEqual(['❓', '❓'])
  const reply = { message: {
    chat: { id: 42 }, from: { id: 42 }, text: 'Завтра',
    reply_to_message: { from: { is_bot: true }, message_id: 102, text: '❓ Дом & сад' },
  } }
  s.receive([reply])
  await flush()
  expect(s.steer).toHaveBeenCalledExactlyOnceWith('one', 'active', 'Какой вариант?\nВторой\n\nКогда?\nЗавтра')
  expect(s.messages().filter(([, text]) => String(text).startsWith('🔵'))).toEqual([[42, '🔵 <b>Дом &amp; сад</b>\nВторой']])
  expect(JSON.stringify(s.messages())).not.toContain('Завтра')
})

it('does not confirm a rejected choice or duplicate it after a successful retry', async () => {
  const s = await askInTelegram()
  s.steer.mockRejectedValueOnce(new Error('failed'))
  s.receive([s.click, s.click, s.click])
  await flush()
  expect(s.steer).toHaveBeenCalledTimes(2)
  expect(s.messages().slice(1)).toEqual([[42, '🔵 <b>Дом &amp; сад</b>\nВторой']])
})

it('drops the choice confirmation when the chat changes during submission', async () => {
  const s = await askInTelegram()
  s.steer.mockImplementationOnce(async () => s.bridge.connectThread('two', 42))
  s.receive([s.click])
  await flush()
  expect(s.steer).toHaveBeenCalledTimes(1)
  expect(s.messages()).toHaveLength(1)
})

it('keeps choices tied to their questions and continues after one confirmation times out', async () => {
  const s = await askInTelegram(undefined, true)
  s.receive([s.click])
  await flush()
  s.send.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
  const callback = s.click.callback_query
  const second = { callback_query: {
    ...callback, id: 'next', data: callback.data.replace(/:0:1$/, ':1:0'),
    message: { ...callback.message, message_id: 102 },
  } }
  s.receive([second, second])
  await flush()
  expect(s.steer).toHaveBeenCalledExactlyOnceWith('one', 'active', 'Какой вариант?\nВторой\n\nКогда?\nСейчас')
  expect(s.asyncQuestions.list()).toEqual([])
  expect(s.send.mock.calls.slice(2).map(([m]) => m)).toMatchObject([
    { text: '🔵 <b>Дом &amp; сад</b>\nВторой', reply_parameters: { message_id: 101 } },
    { text: '🔵 <b>Дом &amp; сад</b>\nСейчас', reply_parameters: { message_id: 102 } },
  ])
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

it('keeps emphasis out of code and URLs in live replies as well as history', async () => {
  const { bridge, item, complete, messages } = setup()
  bridge.configureProgress(true)
  item({ ...update, text: '**Read `a_b`** and `c_d`' })
  complete([{ ...final, text: '__Done__ _now_ on some_file_name [link](https://example.org/a_b_c)' }])
  await flush()
  expect(messages()).toEqual([
    [42, '🟡 <b>Дом</b>\n<i><b>Read </b></i><code>a_b</code><i> and </i><code>c_d</code>'],
    [42, '🟢 <b>Дом</b>\n<b>Done</b> <i>now</i> on some_file_name <a href="https://example.org/a_b_c">link</a>'],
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

it('formats a clipped reply with multiple code identifiers in the picker and /history', async () => {
  const { receive, send, rpc } = setup()
  const text = [
    'x'.repeat(3600), 'Проверяю `one_id` и `two_more_ids`.',
    '---', '# 5. Мой вывод', '**Рекомендую обновить.**', '- **2026.9** — диагностика',
  ].join('\n\n')
  rpc.mockResolvedValue({ thread: { turns: [{ items: [{ ...final, text }] }] } })
  const chat = { id: 42 }
  receive([{ callback_query: { id: 'selection', from: chat, message: { chat }, data: 'thread:saved' } }, historyCommand])
  await flush()
  const messages = send.mock.calls.map(([message]) => message)
  expect(messages).toHaveLength(3)
  expect(messages[1]).toEqual(messages[2])
  expect(messages[1]).toMatchObject({ parse_mode: 'HTML' })
  expect(messages[1].text).toMatch(/^Recent history:\n\n🟢 …x+/u)
  expect(messages[1].text.split('\n\n').slice(-5)).toEqual([
    'Проверяю <code>one_id</code> и <code>two_more_ids</code>.',
    '───', '<b>5. Мой вывод</b>', '<b>Рекомендую обновить.</b>', '- <b>2026.9</b> — диагностика',
  ])
})

it('keeps user text literal and formats each assistant entry independently, including its first line', async () => {
  const { receive, messages, rpc } = setup()
  const items = [
    { type: 'userMessage', content: [{ type: 'text', text: '**literal** & <b> `x_y`' }] },
    { ...update, text: '# Проверяю `a_b`' },
    { ...final, text: '# Вывод\n**См. [тест](https://example.org/a_b_c?x=1&y=2) и `a_b_c`.**\n```\n---\n**literal**\n```' },
  ]
  rpc.mockResolvedValue({ thread: { turns: [{ items }] } })
  receive([historyCommand])
  await flush()
  expect(messages()).toEqual([[42, [
    'Recent history:', '🔵 **literal** &amp; &lt;b&gt; `x_y`', '🟡 <b>Проверяю </b><code>a_b</code>',
    '🟢 <b>Вывод</b>\n<b>См. <a href="https://example.org/a_b_c?x=1&amp;y=2">тест</a> и </b><code>a_b_c</code><b>.</b>\n<pre>---\n**literal**</pre>',
  ].join('\n\n')]])
})

it('falls back to readable history without losing links or treating literal code as Markdown', async () => {
  const { receive, send, rpc } = setup()
  const text = '# Итог\n---\n**См.** [сайт](https://example.org/a_b) и `**a_b** <x>`'
  rpc.mockResolvedValue({ thread: { turns: [{ items: [{ ...final, text }] }] } })
  send.mockResolvedValueOnce(Response.json({ ok: false, error_code: 400, description: 'Bad Request: cannot parse entities' }))
  receive([historyCommand])
  await flush()
  expect(send).toHaveBeenCalledTimes(2)
  expect(send.mock.calls[1][0]).toEqual({
    chat_id: 42, text: 'Recent history:\n\n🟢 Итог\n───\nСм. сайт (https://example.org/a_b) и **a_b** <x>',
  })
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

const imageDirectories: string[] = []
afterEach(async () => { await Promise.all(imageDirectories.splice(0).map(path => rm(path, { recursive: true, force: true }))) })
async function replyImage(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'telegram-outgoing-')); imageDirectories.push(root)
  const path = join(root, 'test image (42).png')
  await writeFile(path, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'))
  return path
}

function setupRich() {
  const s = setup()
  s.rich.mockImplementation(async () => Response.json({ ok: true }))
  return s
}

it('delivers completed image views once in progress order without reading or replaying the turn', async () => {
  const s = setupRich()
  s.bridge.configureProgress(true)
  const first = { type: 'imageView', id: 'light', path: await replyImage() }
  const second = { ...first, id: 'dark', path: await replyImage() }
  s.item(update)
  s.item(first)
  s.item(first)
  s.item(second)
  s.item(partial)
  s.complete([update, first, second, partial, final])
  s.item({ ...second, id: 'late' })
  await vi.waitFor(() => expect(s.rich).toHaveBeenCalledTimes(1))
  expect(s.messages()).toEqual([[42, markedUpdate], [42, markedPartial]])
  expect(s.media).toHaveBeenCalledTimes(2)
  const [before, after] = s.send.mock.invocationCallOrder
  for (const [i, [method, body]] of s.media.mock.calls.entries()) {
    expect(s.media.mock.invocationCallOrder[i]).toBeGreaterThan(before)
    expect(s.media.mock.invocationCallOrder[i]).toBeLessThan(after)
    expect(method).toBe('sendPhoto')
    const form = body as FormData
    expect(form.get('chat_id')).toBe('42')
    expect(form.get('caption')).toBe('🟡 <b>Дом</b>')
    expect(form.get('parse_mode')).toBe('HTML')
    const photo = form.get('photo') as File
    expect(photo.name).toBe('preview.png')
    expect(Buffer.from(await photo.arrayBuffer())).toEqual(await readFile([first, second][i].path))
  }
  expect(after).toBeLessThan(s.rich.mock.invocationCallOrder[0])
  expect(s.rpc).not.toHaveBeenCalled()
})

it('ignores disabled, hidden, incomplete and unmapped views and never echoes attachments', async () => {
  const s = setup()
  const view = { type: 'imageView', id: 'pic', path: await replyImage() }
  s.item(view)
  s.bridge.configureProgress(true)
  s.notify({ method: 'item/started', params: { threadId: 'one', turnId: 't', item: view } })
  s.item(view, 'unmapped')
  s.item(view, 'one', '')
  s.item({ ...view, id: '' })
  s.item({ ...view, delivery: 'async' })
  s.item({ ...view, moderation: { display: { mode: 'hide' } } })
  s.item({ ...view, type: 'userMessage', content: [{ type: 'localImage', path: view.path }] })
  s.item({ ...view, type: 'commandExecution' })
  s.item({ ...view, path: 'relative.png' })
  s.item({ ...view, path: 'https://example.org/a.png' })
  s.complete([view, final])
  await vi.waitFor(() => expect(s.messages()).toEqual([[42, markedFinal]]))
  expect(s.media).not.toHaveBeenCalled()
  expect(s.rpc).not.toHaveBeenCalled()
})

it('shares a preview across its original recipients and rechecks the mapping and setting', async () => {
  const s = setup()
  const path = await replyImage()
  const view = { type: 'imageView', id: 'pic', path }
  s.bridge.configureProgress(true)
  s.bridge.connectThread('one', 43)
  s.bridge.connectThread('one', 44)
  s.media.mockImplementationOnce(async () => {
    await unlink(path)
    s.bridge.connectThread('two', 43)
    return Response.json({ ok: true })
  })
  s.item(view)
  s.bridge.connectThread('one', 45)
  s.item(partial)
  await vi.waitFor(() => expect(s.messages()).toHaveLength(3))
  expect(s.media.mock.calls.map(([, body]) => (body as FormData).get('chat_id'))).toEqual(['42', '44'])
  s.item({ ...view, id: 'queued', path: await replyImage() })
  s.bridge.configureProgress(false)
  s.complete([final])
  await vi.waitFor(() => expect(s.messages()).toHaveLength(6))
  expect(s.media).toHaveBeenCalledTimes(2)
})

it('keeps failed previews private and sends the final reply even after an upload timeout', async () => {
  const s = setup()
  const path = await replyImage()
  const bad = await replyImage()
  await writeFile(bad, 'not a picture')
  const link = path + '.png'
  await symlink(path, link)
  s.bridge.configureProgress(true)
  s.media.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
  for (const [id, source] of [bad, link, path + '.missing.png', path].entries()) {
    s.item({ type: 'imageView', id: String(id), path: source })
  }
  s.complete([final])
  await vi.waitFor(() => expect(s.messages().at(-1)).toEqual([42, markedFinal]))
  expect(s.media.mock.calls.map(([method]) => method)).toEqual(['sendPhoto'])
  expect(JSON.stringify(s.messages())).not.toContain('telegram-outgoing')
  expect(s.rpc).not.toHaveBeenCalled()
})

it('sends one final post with a single header, an uploaded photo between paragraphs and a URL photo', async () => {
  const path = await replyImage()
  const s = setupRich()
  s.bridge.configureProgress(true)
  const text = `Before\n![Cat](<${path}>)\nAfter\n![Plot](https://example.org/a_b.png)`
  s.complete([{ ...final, text }])
  s.complete([final])
  await vi.waitFor(() => expect(s.rich).toHaveBeenCalledOnce())
  const form = s.rich.mock.calls[0][0] as FormData
  expect(form.get('chat_id')).toBe('42')
  const post = JSON.parse(String(form.get('rich_message')))
  expect(post.markdown).toBe('<p>🟢 <b>Дом</b></p>\n\nBefore\n\n![](tg://photo?id=image0 "Cat")\n\nAfter\n\n![](tg://photo?id=image1 "Plot")')
  expect(post.media).toEqual([
    { id: 'image0', media: { type: 'photo', media: 'attach://image0' } },
    { id: 'image1', media: { type: 'photo', media: 'https://example.org/a_b.png' } },
  ])
  expect((form.get('image0') as File).type).toBe('image/png')
  expect(s.send).not.toHaveBeenCalled()
  expect(s.media).not.toHaveBeenCalled()
})

it('sends long Markdown as one rich message without a header when progress is off', async () => {
  const s = setupRich()
  const text = '# Result\n\n| A | B |\n|---|---|\n| a | b |\n\n' + 'x'.repeat(22000)
  s.complete([{ ...final, text }])
  await flush()
  expect(s.rich).toHaveBeenCalledOnce()
  expect(JSON.parse(String(s.rich.mock.calls[0][0]))).toEqual({ chat_id: 42, rich_message: { markdown: text } })
  expect(s.send).not.toHaveBeenCalled()
  expect(s.rpc).not.toHaveBeenCalled()
})

it('keeps mirrored prompts and progress on the existing path and never interprets code as media', async () => {
  const s = setupRich()
  s.bridge.configureProgress(true)
  s.bridge.forwardWebMessage('one', '![User](/tmp/photo.jpg)')
  s.item(update)
  s.complete([{ ...final, text: '`![Cat](/tmp/photo.jpg)`' }])
  await flush()
  expect(s.messages()).toEqual([[42, '🔵 <b>Дом</b>\n![User](/tmp/photo.jpg)'], [42, markedUpdate]])
  expect(s.media).not.toHaveBeenCalled()
  expect(s.rich).toHaveBeenCalledOnce()
  const post = JSON.parse(String(s.rich.mock.calls[0][0])).rich_message
  expect(post.media).toBeUndefined()
  expect(JSON.stringify(post)).toContain('![Cat](/tmp/photo.jpg)')
})

it('uses the same rich history in both entry points without uploading old files or parsing user Markdown', async () => {
  const s = setupRich()
  const items = [
    { type: 'userMessage', content: [{ type: 'text', text: '**literal** <img src="x">' }] },
    update, { ...final, text: '# Result\n**Done**\n![Old](/tmp/old.png)' },
  ]
  s.rpc.mockResolvedValue({ thread: { turns: [{ items }] } })
  const chat = { id: 42 }
  s.receive([{ callback_query: { id: 'select', from: chat, message: { chat }, data: 'thread:saved' } }, historyCommand])
  await flush()
  expect(s.rich).toHaveBeenCalledTimes(2)
  expect(s.rich.mock.calls[0]).toEqual(s.rich.mock.calls[1])
  const post = JSON.parse(String(s.rich.mock.calls[0][0])).rich_message
  expect(post.html).toContain('🔵 **literal** &lt;img')
  expect(post.html).toContain('🟡 Checking')
  expect(post.html).toContain('🟢 Result')
  expect(post.html).toContain('<b>Done</b>')
  expect(post.html).not.toContain('/tmp/old.png')
  expect(s.messages()).toEqual([[42, 'Connected to thread: saved']])
  expect(s.rpc).toHaveBeenCalledTimes(2)
})

it('leaves one blank line between rich history entries, keeping multiline content together', async () => {
  const s = setupRich()
  const items = [
    { type: 'userMessage', content: [{ type: 'text', text: 'First\nSecond' }] },
    update, partial,
    { ...final, delivery: 'async', questions: [{ title: 'Choose' }], text: 'Choose\n- A\n- B' },
    { ...final, text: '# Result\n**Done**' },
  ]
  s.rpc.mockResolvedValue({ thread: { turns: [{ items }] } })
  s.receive([historyCommand])
  await flush()
  expect(s.rich).toHaveBeenCalledOnce()
  const post = JSON.parse(String(s.rich.mock.calls[0][0])).rich_message
  expect(post.html.split('\n<p>&nbsp;</p>\n')).toEqual([
    '<p><b>Recent history:</b></p>',
    '<p>🔵 First</p><p>Second</p>',
    '<p>🟡 Checking</p>',
    '<p>🟡 First result</p>',
    '<p>❓ Choose</p>\n<p>- A</p>\n<p>- B</p>',
    '<h1>🟢 Result</h1>\n<p><b>Done</b></p>',
  ])
})

it('falls back only for the recipient where the rich post was rejected and reuses the loaded file', async () => {
  const path = await replyImage()
  const s = setupRich()
  s.bridge.connectThread('one', 43)
  s.rich.mockImplementationOnce(async () => {
    await unlink(path)
    return Response.json({ ok: false, error_code: 400 }, { status: 400 })
  })
  s.complete([{ ...final, text: `Before\n![Photo](<${path}>)\nAfter` }])
  await vi.waitFor(() => expect(s.rich).toHaveBeenCalledTimes(2))
  expect(s.messages()).toEqual([[42, 'Before'], [42, 'After']])
  expect(s.media).toHaveBeenCalledOnce()
  const second = s.rich.mock.calls[1][0] as FormData
  expect(second.get('chat_id')).toBe('43')
  expect((second.get('image0') as File).size).toBeGreaterThan(0)
})

it.each(['timeout', 'network', 'invalid', '429', '500'])('does not duplicate a rich reply after %s', async failure => {
  const s = setupRich()
  s.rich.mockImplementationOnce(async () => {
    if (failure === 'timeout') throw new DOMException('Timed out', 'TimeoutError')
    if (failure === 'network') throw new TypeError('Fetch failed')
    if (failure === 'invalid') return new Response('...')
    return Response.json({ ok: false, error_code: Number(failure) }, { status: Number(failure) })
  })
  s.complete([{ ...final, text: 'Before\n![Photo](https://example.org/a.png)\nAfter' }])
  await flush()
  expect(s.rich).toHaveBeenCalledOnce()
  expect(s.send).not.toHaveBeenCalled()
  expect(s.media).not.toHaveBeenCalled()
  expect(s.bridge.getStatus().lastError).toContain('delivery failed')
})

it('does not send a fallback to a chat that switched threads while the post was in flight', async () => {
  const s = setupRich()
  s.rich.mockImplementationOnce(async () => {
    s.bridge.connectThread('two', 42)
    return Response.json({ ok: false, error_code: 400 }, { status: 400 })
  })
  s.complete([final])
  await flush()
  expect(s.rich).toHaveBeenCalledOnce()
  expect(s.send).not.toHaveBeenCalled()
})

it('uses the existing chunker for oversized replies without attempting an invalid post', async () => {
  const s = setupRich()
  const text = 'x'.repeat(32769)
  s.complete([{ ...final, text }])
  await flush()
  expect(s.rich).not.toHaveBeenCalled()
  expect(s.messages().map(([, message]) => message).join('')).toBe(text)
})

it('keeps captions, raw HTML and missing media from injecting extra blocks or leaking local paths', async () => {
  const s = setupRich()
  const text = '<tg-button type="copy_text">example</tg-button>\n![Missing](/nonexistent/old.png)\n![A "quote" & B](https://example.org/img.svg)\nAfter'
  s.complete([{ ...final, text }])
  await vi.waitFor(() => expect(s.rich).toHaveBeenCalledOnce())
  const post = JSON.parse(String(s.rich.mock.calls[0][0])).rich_message
  expect(post.markdown).toContain('&lt;tg-button')
  expect(post.markdown).toContain('[Image unavailable] Missing')
  expect(post.markdown).not.toContain('/nonexistent')
  expect(post.markdown).toContain('![](tg://document?id=image0 "A &quot;quote&quot; &amp; B")')
  expect(post.markdown).toMatch(/After$/u)
  expect(post.media).toEqual([{ id: 'image0', media: { type: 'document', media: 'https://example.org/img.svg' } }])
})

it('uploads an assistant image between surrounding text, with the title and alt as caption', async () => {
  const path = await replyImage()
  const s = setup(); s.bridge.configureProgress(true)
  const order: string[] = []
  s.send.mockImplementation(async message => { order.push(message.text); return Response.json({ ok: true }) })
  s.media.mockImplementation(async (method, body) => {
    order.push(method)
    expect(body).toBeInstanceOf(FormData)
    const form = body as FormData
    expect(form.get('chat_id')).toBe('42')
    expect(form.get('caption')).toBe('🟢 <b>Дом</b>\nThe screenshot')
    const photo = form.get('photo') as File
    expect(photo.name).toBe('test image (42).png')
    expect(photo.type).toBe('image/png')
    expect((await photo.arrayBuffer()).byteLength).toBeGreaterThan(0)
    return Response.json({ ok: true })
  })
  s.complete([{ ...final, text: `Before\n![The screenshot](<${path}>)\nAfter` }]); s.complete([final])
  await vi.waitFor(() => expect(order).toEqual(['🟢 <b>Дом</b>\nBefore', 'sendPhoto', '🟢 <b>Дом</b>\nAfter']))
  expect(s.media).toHaveBeenCalledTimes(1)
})

it('loads each image once for multiple recipients', async () => {
  const path = await replyImage()
  const s = setup(); s.bridge.connectThread('one', 43)
  s.media.mockImplementationOnce(async () => { await unlink(path); return Response.json({ ok: true }) })
  s.complete([{ ...final, text: `![Same image](<${path}>)` }])
  await vi.waitFor(() => expect(s.media).toHaveBeenCalledTimes(2))
  expect(s.messages()).toEqual([])
})

it('falls back to a document only after a definite photo rejection', async () => {
  const path = await replyImage(); const s = setup()
  s.media.mockResolvedValueOnce(Response.json({ ok: false, error_code: 400, description: 'PHOTO_INVALID_DIMENSIONS' }))
  s.complete([{ ...final, text: `![Chart](<${path}>)\nStill delivered` }])
  await vi.waitFor(() => expect(s.messages()).toEqual([[42, 'Still delivered']]))
  expect(s.media.mock.calls.map(([method]) => method)).toEqual(['sendPhoto', 'sendDocument'])
  expect((s.media.mock.calls[1][1] as FormData).get('document')).toBeInstanceOf(Blob)
})

it('does not retry media after a timeout and preserves the remaining text', async () => {
  const path = await replyImage(); const s = setup()
  s.media.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
  s.complete([{ ...final, text: `![Chart](<${path}>)\nStill delivered` }])
  await vi.waitFor(() => expect(s.messages().at(-1)).toEqual([42, 'Still delivered']))
  expect(s.media.mock.calls.map(([method]) => method)).toEqual(['sendPhoto'])
  expect(s.messages()[0][1]).toContain('[Image unavailable] Chart')
})

it('reports missing files without dropping surrounding text', async () => {
  const s = setup(); s.complete([{ ...final, text: 'Before\n![Missing](/nonexistent/telegram-image.png)\nAfter' }])
  await vi.waitFor(() => expect(s.messages()).toHaveLength(3))
  expect(s.media).not.toHaveBeenCalled()
  expect(s.messages()[1][1]).toContain('[Image unavailable] Missing')
})

it('leaves literal image syntax in user prompts and code examples untouched', async () => {
  const path = await replyImage(); const s = setup()
  s.bridge.forwardWebMessage('one', `![User text](<${path}>)`)
  s.complete([{ ...final, text: `Example: \`![Code](<${path}>)\`` }])
  await flush(); expect(s.media).not.toHaveBeenCalled()
  expect(s.messages()[0][1]).toContain('![User text]')
})

it('rechecks the mapping before a document fallback after a slow photo rejection', async () => {
  const path = await replyImage(); const s = setup()
  let reject!: () => void
  s.media.mockImplementationOnce(() => new Promise(resolve => { reject = () => resolve(Response.json({ ok: false })) }))
  s.complete([{ ...final, text: `![Image](<${path}>)\nAfter` }])
  await vi.waitFor(() => expect(s.media).toHaveBeenCalledOnce())
  s.bridge.connectThread('two', 42); reject(); await flush()
  expect(s.media).toHaveBeenCalledOnce(); expect(s.messages()).toEqual([])
})

it('lets Telegram fetch an external image URL without a server-side download', async () => {
  const s = setup(); s.complete([{ ...final, text: '![Diagram](https://example.com/image.png)' }])
  await vi.waitFor(() => expect(s.media).toHaveBeenCalledOnce())
  expect(JSON.parse(s.media.mock.calls[0][1] as string)).toMatchObject({ photo: 'https://example.com/image.png', caption: 'Diagram' })
})

it('does not retry a rate-limited photo as a document', async () => {
  const path = await replyImage(); const s = setup()
  s.media.mockResolvedValueOnce(Response.json({ ok: false, error_code: 429 }, { status: 429 }))
  s.complete([{ ...final, text: `![Chart](<${path}>)\nAfter` }])
  await vi.waitFor(() => expect(s.messages().at(-1)).toEqual([42, 'After']))
  expect(s.media.mock.calls.map(([method]) => method)).toEqual(['sendPhoto'])
})

it('only speaks new successful final answers after opt-in, independently of progress', async () => {
  const s = setup()
  const delivered = () => Response.json({ ok: true, result: { message_id: 51 } })
  s.rich.mockImplementation(async () => delivered())
  s.send.mockImplementation(async () => delivered())
  s.complete([final], 'disabled')
  s.bridge.configureVoice(true)
  s.bridge.configureProgress(true)
  s.item(update)
  s.bridge.forwardWebMessage('one', 'User')
  s.notify({ method: 'turn/completed', params: { threadId: 'one', turn: { id: 'failed', status: 'failed', items: [final] } } })
  await flush()
  expect(s.voiceReply).not.toHaveBeenCalled()
  s.bridge.configureProgress(false)
  s.complete([update, final], 'new')
  s.complete([final], 'new')
  await flush()
  expect(s.voiceReply).toHaveBeenCalledExactlyOnceWith('Done', expect.any(AbortSignal))
  expect(s.sendVoice).toHaveBeenCalledOnce()
  const form = s.sendVoice.mock.calls[0][0]
  expect(form.get('chat_id')).toBe('42')
  expect(form.get('reply_parameters')).toBe('{"message_id":51}')
  expect(form.get('disable_notification')).toBe('true')
  expect((form.get('voice') as Blob).type).toBe('audio/ogg')
})

it('shares audio across linked chats and replies to each actual fallback message', async () => {
  const s = setup()
  s.bridge.connectThread('one', 43)
  s.bridge.configureVoice(true)
  s.send.mockImplementation(async message => Response.json({ ok: true, result: { message_id: message.chat_id + 100 } }))
  s.complete([final])
  await flush()
  expect(s.voiceReply).toHaveBeenCalledOnce()
  expect(s.sendVoice.mock.calls.map(([form]) => [form.get('chat_id'), form.get('reply_parameters')])).toEqual([
    ['42', '{"message_id":142}'], ['43', '{"message_id":143}'],
  ])
})

it.each(['switch', 'stop', 'disable', 'token'])('does not deliver stale voice after %s', async reason => {
  const s = setup()
  s.bridge.configureVoice(true)
  s.rich.mockImplementation(async () => Response.json({ ok: true, result: { message_id: 3 } }))
  let finish!: (value: Buffer) => void
  s.voiceReply.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  s.complete([final])
  await flush()
  expect(s.voiceReply).toHaveBeenCalledOnce()
  s.bridge.forwardWebMessage('one', 'next')
  await flush()
  expect(s.messages()).toEqual([[42, '🔵 <b>Дом</b>\nnext']])
  if (reason === 'switch') {
    s.bridge.connectThread('two', 42)
    s.bridge.connectThread('one', 42)
  } else if (reason === 'disable') {
    s.bridge.configureVoice(false)
    s.bridge.configureVoice(true)
  } else if (reason === 'token') s.bridge.configureToken('changed')
  else s.bridge.stop()
  finish(Buffer.from('late'))
  await flush()
  expect(s.sendVoice).not.toHaveBeenCalled()
})

it('does not generate voice without confirmation of text delivery', async () => {
  const s = setup()
  s.bridge.configureVoice(true)
  s.rich.mockRejectedValueOnce(new Error('no acknowledgement'))
  s.complete([final], 'a')
  s.complete([final], 'b')
  await flush()
  expect(s.voiceReply).not.toHaveBeenCalled()
  expect(s.send).toHaveBeenCalledOnce()
})

it('does not resend text after a voice failure and keeps the next turn working', async () => {
  const s = setup()
  s.bridge.configureVoice(true)
  s.rich.mockImplementation(async () => Response.json({ ok: true, result: { message_id: 52 } }))
  s.voiceReply.mockRejectedValueOnce(new Error('private data'))
  s.sendVoice.mockRejectedValueOnce(new Error('timeout'))
  for (const id of ['one', 'two', 'three']) {
    s.complete([final], id)
    await flush()
  }
  expect(s.rich).toHaveBeenCalledTimes(3)
  expect(s.send).not.toHaveBeenCalled()
  expect(s.sendVoice).toHaveBeenCalledTimes(2)
  expect(s.bridge.getStatus().lastError).not.toContain('private')
})
