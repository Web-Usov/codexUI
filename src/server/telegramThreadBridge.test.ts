import { afterEach, expect, it, vi } from 'vitest'
import { TelegramThreadBridge } from './telegramThreadBridge'

type Notification = { method: string; params: unknown }
type Message = { chat_id: number; text: string }

function setup() {
  let notify!: (value: Notification) => void
  const rpc = vi.fn().mockResolvedValue({ thread: { turns: [] } })
  const send = vi.fn(async (_message: Message) => Response.json({ ok: true }))
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/getUpdates')) return new Promise(() => {})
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
  })
  bridge.connectThread('one', 42)
  const item = (value: unknown, threadId = 'one', turnId = 't') =>
    notify({ method: 'item/completed', params: { threadId, turnId, item: value } })
  const complete = (items: unknown[], id = 't') =>
    notify({ method: 'turn/completed', params: { threadId: 'one', turn: { id, items } } })
  const messages = () => send.mock.calls.map(([message]) => [message.chat_id, message.text])
  return { bridge, notify, item, complete, send, messages, rpc }
}

const update = { type: 'agentMessage', id: 'a', phase: 'commentary', text: 'Checking' }
const partial = { ...update, id: 'b', phase: 'partial_answer', text: 'First result' }
const final = { ...update, id: 'c', phase: 'final_answer', text: 'Done' }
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
  expect(messages()).toEqual([[42, 'Checking'], [43, 'Checking'], [42, 'First result'], [43, 'First result']])
  complete([final])
  complete([final])
  item(partial)
  await flush()
  expect(messages().slice(4)).toEqual([[42, 'Done'], [43, 'Done']])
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
  expect(messages()).toEqual([[42, 'Checking']])
  release()
  await flush()
  expect(messages().at(-1)).toEqual([42, 'Done'])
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
  expect(messages().slice(1)).toEqual([[43, 'Checking']])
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
  expect(messages()).toEqual([[42, 'Checking'], [42, 'Done']])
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
  expect(messages()).toEqual([[42, 'a'.repeat(3500)]])
})
