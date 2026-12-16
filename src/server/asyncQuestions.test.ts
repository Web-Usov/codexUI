import { expect, it, vi } from 'vitest'
import { AsyncQuestions } from './asyncQuestions'
import { TelegramQuestions } from './telegramQuestions'

function setup() {
  const notify = vi.fn()
  const steer = vi.fn().mockResolvedValue({})
  const pending = new AsyncQuestions(notify, steer)
  const item = {
    type: 'agentMessage', id: 'item', phase: 'final_answer', delivery: 'async',
    questions: [{ title: 'Какой вариант?', options: ['Первый', 'Второй'] }],
  }
  const ask = (changes: Record<string, unknown> = {}) => pending.observe({
    method: 'item/completed', params: { threadId: 'one', turnId: 'active', item: { ...item, ...changes } },
  })
  const finish = (id: string) => pending.observe({
    method: 'turn/completed', params: { threadId: 'one', turn: { id, status: 'interrupted' } },
  })
  return { notify, steer, pending, ask, finish }
}

it('only exposes visible structured async questions, deduplicates until turn end and expires cancelled questions', async () => {
  const { ask, notify, pending, finish, steer } = setup()
  ask({ moderation: { display: { mode: 'hide' } } })
  ask({ type: 'reasoning' })
  ask({ delivery: null })
  ask({ questions: null })
  ask({ questions: [{ title: ' ' }] })
  expect(notify).not.toHaveBeenCalled()
  ask()
  ask()
  finish('other')
  const [request] = pending.list()
  expect(request.id).toBeLessThan(0)
  expect(notify.mock.calls).toEqual([[{ method: 'server/request', params: request }]])
  finish('active')
  expect(pending.list()).toEqual([])
  expect(notify.mock.lastCall?.[0].method).toBe('server/request/resolved')
  await expect(pending.answer(request.id, ['Второй'])).rejects.toThrow()
  expect(steer).not.toHaveBeenCalled()
})

it('accepts only one reply across clients and sends it to the originating turn', async () => {
  const { pending, ask, steer } = setup()
  ask()
  const id = pending.list()[0].id
  for (const invalid of [[], [''], ['A', 'B'], null]) await expect(pending.answer(id, invalid)).rejects.toThrow()
  const results = await Promise.allSettled([pending.answer(id, ['Свой ответ']), pending.answer(id, ['Второй'])])
  expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected'])
  expect(steer.mock.calls).toEqual([['one', 'active', 'Какой вариант?\nСвой ответ']])
  ask()
  expect(pending.list()).toEqual([])
})

it('retains the form on RPC failure, then invalidates it on app-server reset', async () => {
  const { pending, ask, steer } = setup()
  ask({ questions: [{ title: 'Что добавить?', options: null }] })
  const id = pending.list()[0].id
  steer.mockRejectedValueOnce(new Error('failed'))
  await expect(pending.answer(id, ['Текст'])).rejects.toThrow('failed')
  expect(pending.list()).toHaveLength(1)
  pending.reset()
  expect(pending.list()).toEqual([])
  await expect(pending.answer(id, ['Текст'])).rejects.toThrow()
  expect(steer).toHaveBeenCalledTimes(1)
})

it('keeps Telegram buttons scoped to the chat, message and question, combining choice and free text once', async () => {
  const { pending, ask, steer } = setup()
  ask({ questions: [{ title: 'Когда?', options: ['Позже', 'Сейчас'] }, { title: 'Где?', options: null }] })
  const [request] = pending.list()
  let messageId = 0
  const call = vi.fn(async (method: string, _params: Record<string, unknown>) =>
    method === 'sendMessage' ? { result: { message_id: ++messageId } } : {})
  const telegram = new TelegramQuestions(call, (id, answers) => pending.answer(id, answers))
  await telegram.open(request, 77, 'Чат')
  await telegram.open(request, 77, 'Чат')
  const data = 'q:' + request.id + ':0:1'
  expect(call).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(call.mock.calls[0])).toContain(data)
  expect(await telegram.choose(76, 1, data)).toContain('закрыт')
  expect(await telegram.choose(77, 2, data)).toContain('закрыт')
  expect(await telegram.choose(77, 1, data)).toContain('следующий')
  expect(await telegram.choose(77, 1, data)).toContain('закрыт')
  expect(await telegram.reply(76, 2, 'Дома')).toContain('закрыт')
  expect(steer).not.toHaveBeenCalled()
  expect(await telegram.reply(77, 2, 'Дома')).toContain('передан')
  expect(await telegram.reply(77, 2, 'Дома')).toContain('закрыт')
  expect(steer.mock.calls).toEqual([['one', 'active', 'Когда?\nСейчас\n\nГде?\nДома']])
})
