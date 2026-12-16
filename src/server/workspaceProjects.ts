import { mkdir, realpath, rmdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { isProjectlessChatPath } from '../pathUtils.js'
import { projectBaseDirectory, projectFolderOptions, validProjectName, type ProjectOption, type ProjectRoots } from '../workspaceProjects.js'

type Roots = ProjectRoots & { remoteProjects: unknown[] }
export type ProjectList = { items: ProjectOption[]; cursor?: string; saved: boolean }
export type ProjectSelection =
  | { kind: 'existing'; path: string; saved: boolean }
  | { kind: 'create'; parent: string; name: string }

export function newProjectPath(parent: string, name: string): string {
  if (!isAbsolute(parent) || !validProjectName(name) || (process.platform === 'win32' && /[:*?"<>|]|[.]$/u.test(name.trim()))) {
    throw new Error('Enter a single project folder name.')
  }
  return join(parent, name.trim())
}

function registered(roots: Roots): boolean {
  return roots.order.length > 0 || roots.remoteProjects.length > 0
}

export class WorkspaceProjects {
  constructor(
    private readonly read: () => Promise<Roots>,
    private readonly register: (path: string, previous: string[]) => Promise<void>,
    private readonly rpc: (method: string, params: unknown) => Promise<unknown>,
  ) {}

  private async threadFolders(cursor?: string): Promise<{ paths: string[]; cursor?: string }> {
    const page = await this.rpc('thread/list', {
      archived: false, limit: 100, sortKey: 'updated_at', modelProviders: [], cursor: cursor ?? null,
    }) as { data: { cwd?: string }[]; nextCursor?: string }
    const paths = page.data.map(row => row.cwd ?? '').filter(path => isAbsolute(path) && !isProjectlessChatPath(path))
    return { paths, cursor: page.nextCursor || undefined }
  }

  async list(previous?: ProjectList): Promise<ProjectList> {
    const roots = await this.read()
    if (registered(roots)) {
      return { items: projectFolderOptions(roots, []).filter(item => isAbsolute(item.value)), saved: true }
    }
    // With no explicit roots the UI groups non-archived threads by cwd.
    // Only read one page at a time when browsing.
    const { paths, cursor } = await this.threadFolders(previous?.cursor)
    const all = [...(previous?.items.map(item => item.value) ?? []), ...paths]
    const items = projectFolderOptions(roots, all.map(value => ({ value, label: '' })))
    return { items, cursor, saved: false }
  }

  private async implicitFolders(current: () => boolean): Promise<string[]> {
    if (registered(await this.read())) return []
    const paths = new Set<string>()
    const cursors = new Set<string>()
    let cursor: string | undefined
    do {
      if (!current() || (cursor && cursors.has(cursor))) throw new Error('Could not load projects.')
      if (cursor) cursors.add(cursor)
      const page = await this.threadFolders(cursor)
      for (const path of page.paths) paths.add(path)
      cursor = page.cursor
    } while (cursor)
    return Array.from(paths)
  }

  async parentDirectory(path: string): Promise<string> {
    if (!isAbsolute(path) || !(await stat(path)).isDirectory()) throw new Error('Choose an existing parent folder.')
    return realpath(path)
  }

  async baseDirectory(items: ProjectOption[], threadId?: string): Promise<string> {
    let selected = ''
    if (threadId) {
      const result = await this.rpc('thread/read', { threadId, includeTurns: false }) as { thread?: { cwd?: string } }
      const cwd = result.thread?.cwd
      if (cwd && isAbsolute(cwd) && !isProjectlessChatPath(cwd)) selected = cwd
    }
    return this.parentDirectory(projectBaseDirectory(selected, items, homedir()))
  }

  async open(selection: ProjectSelection, current: () => boolean = () => true): Promise<string> {
    if (selection.kind === 'existing') {
      const { path, saved } = selection
      const roots = await this.read()
      if ((registered(roots) ? !roots.order.includes(path) : saved) ||
          await realpath(path) !== path || !(await stat(path)).isDirectory()) {
        throw new Error('Project is no longer available.')
      }
      return path
    }

    const path = newProjectPath(selection.parent, selection.name)
    if (await this.parentDirectory(selection.parent) !== resolve(selection.parent)) {
      throw new Error('Choose the real parent folder.')
    }
    // The first saved root switches the sidebar to explicit filtering. Retain
    // previously visible project folders in the same workspace update.
    const previous = await this.implicitFolders(current)
    if (!current()) throw new Error('Project creation cancelled.')
    await mkdir(path)
    try {
      if (!current()) throw new Error('Project creation cancelled.')
      await this.register(path, previous)
    } catch (error) {
      await rmdir(path).catch(() => {}) // Only remove an empty directory we just created.
      throw error
    }
    return path
  }
}
