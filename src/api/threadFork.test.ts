import { afterEach, expect, it, vi } from 'vitest'
import { forkThreadHistory } from './codexGateway'

afterEach(() => { vi.unstubAllGlobals() })

function stubFork(ids: string[], start = 0, id = 'copy') {
  const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
    result: { threadTurnStartIndex: start, thread: {
      id, cwd: '/lab', turns: ids.map(id => ({ id, items: [{ type: 'agentMessage', id, text: id }] })),
    } },
  }))
  vi.stubGlobal('fetch', request)
  return request
}

it('forks before the first prompt without a rollback or a file request', async () => {
  const request = stubFork([])
  const result = await forkThreadHistory('source', { beforeTurnId: 'first', turnIndex: 0 })
  expect(result.messages).toEqual([])
  expect(request).toHaveBeenCalledTimes(1)
  expect(JSON.parse(String(request.mock.calls[0][1].body))).toEqual({
    method: 'thread/fork', params: { threadId: 'source', beforeTurnId: 'first', persistExtendedHistory: true },
  })
})

it('preserves paging and the exact boundary when forking after a reply', async () => {
  const request = stubFork(['previous'], 22)
  const result = await forkThreadHistory('source', { lastTurnId: 'previous', turnIndex: 22 })
  expect(JSON.parse(String(request.mock.calls[0][1].body)).params.lastTurnId).toBe('previous')
  expect(result.hasMoreOlder).toBe(true)
  expect(result.messages[0].turnIndex).toBe(22)
  expect(result.turnIndexByTurnId).toEqual({ previous: 22 })
})

it('stops when the server ignores the boundary or reuses the source id', async () => {
  for (const [ids, id] of [[['one', 'two'], 'copy'], [['one'], 'source'], [['two'], 'copy']] as const) {
    const request = stubFork([...ids], 0, id)
    await expect(forkThreadHistory('source', { beforeTurnId: 'two', turnIndex: 1 })).rejects.toThrow('boundary')
    expect(request).toHaveBeenCalledTimes(1)
  }
})
