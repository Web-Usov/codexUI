import { afterEach, expect, it, vi } from 'vitest'
import { getThreadQueueState } from './codexGateway'

afterEach(() => { vi.unstubAllGlobals() })

it('distinguishes an invalid queue response from a valid empty queue', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: {} }, { headers: { ETag: 'r1' } }))
  vi.stubGlobal('fetch', fetch)
  await expect(getThreadQueueState()).rejects.toThrow('Invalid thread queue state')
  await expect(getThreadQueueState()).rejects.toThrow('Invalid thread queue state')
  await expect(getThreadQueueState()).resolves.toEqual({ state: {}, revision: 'r1' })
})
