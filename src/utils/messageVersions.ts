// Store only navigation links, never message text. A thread can be a member of
// different version groups at different turns.
export type VersionGroup = { turnIndex: number; threads: string[] }
const key = 'codex-web-local.edit-versions.v1'
const maxGroups = 200

export function loadMessageVersions(): VersionGroup[] {
  try {
    const rows: unknown = JSON.parse(window.localStorage.getItem(key) || '[]')
    if (!Array.isArray(rows)) return []
    return rows.filter(row => row && Number.isSafeInteger(row.turnIndex) && row.turnIndex >= 0
      && Array.isArray(row.threads) && row.threads.length > 1
      && row.threads.every((id: unknown) => typeof id === 'string' && id.trim())).slice(-maxGroups)
  } catch {
    return []
  }
}

export function linkMessageVersion(groups: VersionGroup[], source: string, branch: string, turnIndex: number): VersionGroup[] {
  const match = groups.find(row => row.turnIndex === turnIndex && row.threads.includes(source))
  const threads = [...new Set([...(match?.threads ?? [source]), branch])]
  const next = [...groups.filter(row => row !== match), { turnIndex, threads }].slice(-maxGroups)
  try {
    window.localStorage.setItem(key, JSON.stringify(next))
  } catch {
    // Navigation still works in this tab when browser storage is unavailable.
  }
  return next
}
