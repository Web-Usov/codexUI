// The installed app-server also emits "completed" and model metadata,
// which are newer than the generated DTOs checked into this repository.
export type AgentStatus = 'Started' | 'Pending' | 'Running' | 'Completed' | 'Interrupted' | 'Failed' | 'Closed' | 'Not found' | 'Unknown'
export type AgentEvent = {
  key: string
  turnId: string
  threadId: string
  path?: string
  model?: string
  status?: AgentStatus
  action: string
  prompt?: string
  message?: string
}

const statuses = new Map<string, AgentStatus>([
  ['pendingInit', 'Pending'], ['started', 'Started'], ['running', 'Running'],
  ['completed', 'Completed'], ['errored', 'Failed'], ['interrupted', 'Interrupted'],
  ['shutdown', 'Closed'], ['notFound', 'Not found'],
])
const actions = new Map([
  ['spawnAgent', 'Task'], ['sendInput', 'Input'], ['wait', 'Wait'],
  ['sendMessage', 'Message'], ['followupTask', 'Follow-up'], ['resumeAgent', 'Resume'],
  ['interruptAgent', 'Interrupt'], ['closeAgent', 'Close'], ['listAgents', 'Status'],
])
const activities = new Map([
  ['started', 'Started'], ['interacted', 'Interaction'], ['interrupted', 'Interrupted'],
  ['completed', 'Completed'],
])

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function agentEventsForItem(turnId: string, value: unknown): AgentEvent[] {
  const item = record(value)
  if (!item || (item.type !== 'subAgentActivity' && item.type !== 'collabAgentToolCall')) return []
  const id = text(item.id)
  if (!id) return []
  const model = [text(item.model), text(item.reasoningEffort)].filter(Boolean).join(' · ')
  if (item.type === 'subAgentActivity') {
    const threadId = text(item.agentThreadId)
    const kind = text(item.kind)
    const action = activities.get(kind)
    if (!threadId || !action) return []
    return [{
      key: JSON.stringify([turnId, id, threadId]), turnId, threadId, model,
      path: text(item.agentPath), action, status: statuses.get(kind),
    }]
  }

  const states = record(item.agentsStates) ?? {}
  const receivers = Array.isArray(item.receiverThreadIds) ? item.receiverThreadIds.map(text) : []
  const targets = new Set([...receivers, ...Object.keys(states)])
  const events: AgentEvent[] = []
  for (const threadId of targets) {
    if (!threadId || threadId === item.senderThreadId) continue
    const state = record(states[threadId])
    // A completed tool call (especially spawn or wait) need not mean a completed agent.
    events.push({
      key: JSON.stringify([turnId, id, threadId]), turnId, threadId, model,
      action: actions.get(text(item.tool)) ?? 'Activity',
      status: statuses.get(text(state?.status)),
      prompt: text(item.prompt), message: text(state?.message),
    })
  }
  return events
}

export function agentEventsForTurns(turns: { id: string; items: unknown[] }[]): AgentEvent[] {
  const events: AgentEvent[] = []
  if (!Array.isArray(turns)) return events
  for (const turn of turns) {
    if (!Array.isArray(turn?.items)) continue
    for (const item of turn.items) {
      const row = record(item)
      if (row?.type === 'subAgentActivity' || row?.type === 'collabAgentToolCall') {
        events.push(...agentEventsForItem(turn.id, item))
      }
    }
  }
  return events
}

// Preserve the first position of a call when its completion replaces its start.
export function mergeAgentEvents(first: AgentEvent[], next: AgentEvent[]): AgentEvent[] {
  const byKey = new Map(first.map(event => [event.key, event]))
  for (const event of next) {
    const previous = byKey.get(event.key)
    byKey.set(event.key, previous ? {
      ...event, model: event.model || previous.model, path: event.path || previous.path,
      status: event.status ?? previous.status, prompt: event.prompt || previous.prompt,
      message: event.message || previous.message,
    } : event)
  }
  return [...byKey.values()]
}

// Hydration can race with a live update. Older pages precede the snapshot,
// while notifications received after the request started take precedence.
export function hydrateAgentEvents(
  beforeLoad: AgentEvent[],
  current: AgentEvent[],
  snapshot: AgentEvent[],
  turnIds: string[],
): AgentEvent[] {
  const loaded = new Set(turnIds)
  const older = beforeLoad.filter(event => !loaded.has(event.turnId))
  const known = new Set(beforeLoad)
  const received = new Set(snapshot.map(event => event.key))
  const streamed = current.filter(event => !known.has(event) || (loaded.has(event.turnId) && !received.has(event.key)))
  return mergeAgentEvents([...older, ...snapshot], streamed)
}

export type AgentRow = {
  threadId: string
  path: string
  model: string
  status: AgentStatus
  events: AgentEvent[]
}

export function groupAgentEvents(events: AgentEvent[]): AgentRow[] {
  const rows = new Map<string, AgentRow>()
  for (const event of events) {
    let row = rows.get(event.threadId)
    if (!row) {
      row = { threadId: event.threadId, path: '', model: '', status: 'Unknown', events: [] }
      rows.set(event.threadId, row)
    }
    row.path = event.path || row.path
    row.model = event.model || row.model
    row.status = event.status ?? row.status
    row.events.push(event)
  }
  return [...rows.values()].sort((a, b) => a.path.localeCompare(b.path))
}
