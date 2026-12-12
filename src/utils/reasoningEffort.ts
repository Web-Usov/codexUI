import type { ReasoningEffort } from '../types/codex.js'

export type ModelReasoningMetadata = {
  id: string
  defaultReasoningEffort: ReasoningEffort
  supportedReasoningEfforts: ReasoningEffort[]
}

// Model catalogs evolve independently of the UI. Keep opaque IDs when reading
// preferences and queued turns, then check support against the selected model.
export function normalizeReasoningEffort(value: unknown): ReasoningEffort {
  const id = typeof value === 'string' ? value.trim() : ''
  return /^[a-z0-9][a-z0-9_.-]{0,63}$/iu.test(id) ? id : ''
}

const legacyEfforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh']

export function reasoningEffortsForModel(metadata?: ModelReasoningMetadata): readonly ReasoningEffort[] {
  return metadata?.supportedReasoningEfforts.length ? metadata.supportedReasoningEfforts : legacyEfforts
}

export function resolveReasoningEffort(preferred: ReasoningEffort, metadata?: ModelReasoningMetadata): ReasoningEffort {
  const supported = reasoningEffortsForModel(metadata)
  if (supported.includes(preferred)) return preferred
  if (metadata?.defaultReasoningEffort && supported.includes(metadata.defaultReasoningEffort)) {
    return metadata.defaultReasoningEffort
  }
  return supported.includes('medium') ? 'medium' : supported[0]
}

export function reasoningOptionsForModel(metadata?: ModelReasoningMetadata) {
  return reasoningEffortsForModel(metadata).map(value => ({
    value,
    label: value === 'xhigh' ? 'Extra high' : value.charAt(0).toUpperCase() + value.slice(1).replace(/[_-]/g, ' '),
  }))
}
