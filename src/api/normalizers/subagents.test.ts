import { describe, expect, it } from 'vitest'
import { agentEventsForItem, agentEventsForTurns, groupAgentEvents, hydrateAgentEvents, mergeAgentEvents } from './subagents'

const start = {
  type: 'subAgentActivity', id: 'start', agentThreadId: 'a', agentPath: '/root/check',
  kind: 'started', model: 'test-model', reasoningEffort: 'high',
}
const call = {
  type: 'collabAgentToolCall', id: 'call', tool: 'spawnAgent', senderThreadId: 'main',
  receiverThreadIds: ['a'], status: 'completed', prompt: 'Check the build',
}

describe('subagent activity', () => {
  it('distinguishes a recorded start from an explicit running state and retains metadata', () => {
    const initial = agentEventsForItem('turn', start)
    expect(initial[0].status).toBe('Started')
    const events = agentEventsForTurns([{ id: 'turn', items: [
      start, { ...start, kind: 'completed', id: 'done', model: null, reasoningEffort: null },
      { ...start, kind: 'interacted', id: 'message', model: null, reasoningEffort: null },
    ] }])
    const rows = groupAgentEvents(events)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ model: 'test-model · high', path: '/root/check', status: 'Completed' })
    expect(rows[0].events).toHaveLength(3)
  })

  it('replaces a repeated tool call without treating tool completion as agent completion', () => {
    const initial = agentEventsForItem('t', call)
    expect(groupAgentEvents(initial)[0].status).toBe('Unknown')
    const update = agentEventsForItem('t', { ...call, prompt: null, agentsStates: { a: { status: 'running' } } })
    const merged = mergeAgentEvents(mergeAgentEvents(initial, update), update)
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({ status: 'Running', prompt: 'Check the build' })
  })

  it('handles multi-target waits, state-only receivers and older pages', () => {
    const events = agentEventsForItem('t2', {
      ...call, receiverThreadIds: ['main', 'a', 'a'], tool: 'wait', prompt: null,
      agentsStates: { a: { status: 'completed', message: 'ok' }, b: { status: 'errored', message: 'failed' } },
    })
    const rows = groupAgentEvents(mergeAgentEvents(agentEventsForItem('t1', call), events))
    expect(rows.map(row => row.status)).toEqual(['Completed', 'Failed'])
    expect(rows[0].events.map(event => event.message)).toEqual(['', 'ok'])
    expect(rows[1].events[0].message).toBe('failed')
  })

  it('keeps older pages and live-only events across repeated snapshots', () => {
    const older = agentEventsForItem('old', start)
    const page = agentEventsForItem('new', call)
    const live = agentEventsForItem('new', { ...start, kind: 'completed', id: 'end' })
    const before = [...older, ...page, ...live]
    const after = hydrateAgentEvents(before, before, page, ['new'])
    expect(after).toEqual(before)
    expect(groupAgentEvents(after)[0].status).toBe('Completed')
  })

  it('ignores malformed items and ordinary messages', () => {
    expect(agentEventsForTurns([{ id: 't', items: [null, {}, { type: 'agentMessage' },
      { ...start, agentThreadId: null }, { ...call, receiverThreadIds: [null, ''] }] }])).toEqual([])
  })
})
