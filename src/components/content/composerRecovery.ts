import { shallowReactive } from 'vue'
import type { ComposerDraftPayload } from './ThreadComposer.vue'

export type SubmissionReceipt = {
  moveToThread: (threadId: string) => void
  complete: (accepted: boolean) => void
}

type Entry = { draft: ComposerDraftPayload; pending: boolean }

function isDraft(value: unknown): value is ComposerDraftPayload {
  if (!value || typeof value !== 'object') return false
  const draft = value as Partial<ComposerDraftPayload>
  return typeof draft.text === 'string'
    && Array.isArray(draft.imageUrls) && draft.imageUrls.every(url => typeof url === 'string')
    && Array.isArray(draft.skills) && draft.skills.every(skill =>
      skill && typeof skill.name === 'string' && typeof skill.path === 'string')
    && Array.isArray(draft.fileAttachments) && draft.fileAttachments.every(file =>
      file && typeof file.label === 'string' && typeof file.path === 'string' && typeof file.fsPath === 'string')
}

// Each tab owns its in-flight submissions. Reloading loses knowledge of the RPC
// outcome, so a saved copy is offered for manual recovery and never replayed.
export function createComposerRecovery() {
  const entries = shallowReactive(new Map<string, Entry[]>())
  const key = (threadId: string) => 'codex-web-local.unconfirmed.v1.' + threadId

  function read(threadId: string): Entry[] {
    const current = entries.get(threadId)
    if (current) return current
    try {
      const raw = window.sessionStorage.getItem(key(threadId))
      if (!raw) return []
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      const recovered = parsed.filter(isDraft).map(draft => ({ draft, pending: false }))
      entries.set(threadId, recovered)
      return recovered
    } catch {
      return []
    }
  }

  function save(threadId: string, next: Entry[]): boolean {
    if (next.length) entries.set(threadId, next)
    else entries.delete(threadId)
    try {
      if (next.length) window.sessionStorage.setItem(key(threadId), JSON.stringify(next.map(row => row.draft)))
      else window.sessionStorage.removeItem(key(threadId))
      return true
    } catch {
      // Retain the in-memory copy if storage is unavailable or full.
      return false
    }
  }

  function remove(threadId: string, entry: Entry): void {
    save(threadId, read(threadId).filter(row => row !== entry))
  }

  function begin(threadId: string, draft: ComposerDraftPayload): SubmissionReceipt {
    const entry = { draft, pending: true }
    save(threadId, [...read(threadId), entry])
    return {
      moveToThread(newId) {
        if (!entry.pending || threadId === newId) return
        const next = [...read(newId), entry]
        const saved = save(newId, next)
        remove(threadId, entry)
        // The temporary second copy may have exceeded the tab's storage quota.
        if (!saved) save(newId, next)
        threadId = newId
      },
      complete(accepted) {
        if (!entry.pending) return
        entry.pending = false
        if (accepted) remove(threadId, entry)
        else entries.set(threadId, [...read(threadId)])
      },
    }
  }

  return { begin, unconfirmed: (threadId: string) => read(threadId).filter(row => !row.pending), remove }
}

export const composerRecovery = createComposerRecovery()
