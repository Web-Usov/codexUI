import { getPathLeafName, getPathParent, isProjectlessChatPath, normalizePathForUi } from './pathUtils.js'

export type ProjectRoots = { order: string[]; projectOrder: string[]; labels: Record<string, string> }
export type ProjectOption = { value: string; label: string }

export function validProjectName(name: string): boolean {
  const part = name.trim()
  return !!part && part !== '.' && part !== '..' && new TextEncoder().encode(part).length <= 255 && !/[\\/\x00-\x1f\x7f]/u.test(part)
}

export function projectBaseDirectory(selected: string, projects: ProjectOption[], home: string): string {
  const cwd = selected.trim() || projects[0]?.value || ''
  return getPathParent(cwd) || home.trim()
}

// The same local folder picker backs the WebUI and other clients. Saved roots
// take precedence, followed by visible thread groups, including unsaved roots.
export function projectFolderOptions(roots: ProjectRoots, groups: ProjectOption[], selected = ''): ProjectOption[] {
  const saved = new Set(roots.order)
  const paths = new Set([...roots.projectOrder.filter(path => saved.has(path)), ...saved])
  const entries = new Map<string, string>()
  for (const path of paths) entries.set(path, roots.labels[path]?.trim() || '')
  for (const { value, label } of groups) {
    const path = value.trim()
    if (path && !entries.has(path) && !isProjectlessChatPath(path)) entries.set(path, label.trim())
  }
  const first = selected.trim()
  const pin = first && !entries.has(first)
  const ordered = Array.from(entries)
  if (pin) ordered.unshift([first, ''])
  const counts = new Map<string, number>()
  for (const [path] of ordered) {
    const leaf = getPathLeafName(path)
    counts.set(leaf, (counts.get(leaf) ?? 0) + 1)
  }
  return ordered.map(([value, label]) => {
    const leaf = getPathLeafName(value)
    return { value, label: label || (counts.get(leaf) === 1 && leaf ? leaf : normalizePathForUi(value)) }
  })
}
