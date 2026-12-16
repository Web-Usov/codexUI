import { mkdir, mkdtemp, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { projectBaseDirectory, projectFolderOptions, validProjectName } from '../workspaceProjects'
import { newProjectPath, WorkspaceProjects } from './workspaceProjects'

const empty = { order: [], labels: {}, projectOrder: [], remoteProjects: [] }

it('shares project ordering, labels, same-name disambiguation and parent selection across clients', () => {
  const options = projectFolderOptions({
    order: ['/a/demo', '/b/demo', '/c/third'],
    projectOrder: ['/b/demo', 'remote', '/b/demo'],
    labels: { '/c/third': 'Label' },
  }, [
    { value: '/a/demo', label: 'Ignored' },
    { value: '/work/recent', label: '' },
    { value: '/home/user/Documents/Codex/2026-12-16/chat', label: 'Chat' },
  ])
  expect(options).toEqual([
    { value: '/b/demo', label: '/b/demo' },
    { value: '/a/demo', label: '/a/demo' },
    { value: '/c/third', label: 'Label' },
    { value: '/work/recent', label: 'recent' },
  ])
  expect(projectBaseDirectory('/c/third', options, '/home')).toBe('/c')
  expect(projectBaseDirectory('', options, '/home')).toBe('/b')
  expect(projectBaseDirectory('', [], '/home')).toBe('/home')
  expect(projectFolderOptions(empty, [], '/chosen/folder')).toEqual([{ value: '/chosen/folder', label: 'folder' }])
})

it('validates single folder names in both the form and the server', () => {
  for (const name of ['', ' ', '.', '..', '../out', '/root', 'a\\b', 'a\nb', 'a\0b']) {
    expect(validProjectName(name)).toBe(false)
    expect(() => newProjectPath(tmpdir(), name)).toThrow()
  }
  expect(newProjectPath(tmpdir(), ' Проект 42 ')).toBe(join(tmpdir(), 'Проект 42'))
})

it('retains the implicit folders from all pages on the first creation, and skips history for saved roots', async () => {
  const parent = await realpath(await mkdtemp(join(tmpdir(), 'project-test-')))
  try {
    const path = join(parent, 'demo')
    const old = join(parent, 'old')
    const other = join(parent, 'other')
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ cwd: old }, { cwd: old }], nextCursor: 'second' })
      .mockResolvedValueOnce({ data: [{ cwd: other }, { cwd: old }, { cwd: '' }] })
    const register = vi.fn(async () => {})
    const roots = { ...empty, order: [] as string[] }
    const projects = new WorkspaceProjects(async () => roots, register, rpc)
    expect(await projects.open({ kind: 'create', parent, name: 'demo' })).toBe(path)
    expect(register).toHaveBeenCalledWith(path, [old, other])
    expect(rpc.mock.calls.map(call => call[1].cursor)).toEqual([null, 'second'])
    roots.order = [path, old, other]
    expect((await projects.list()).items.map(item => item.value)).toEqual(roots.order)
    await expect(projects.open({ kind: 'create', parent, name: 'demo' })).rejects.toMatchObject({ code: 'EEXIST' })
    expect(register).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledTimes(2)
  } finally { await rm(parent, { recursive: true, force: true }) }
})

it('leaves existing folders alone and cleans up only a new empty directory after a failed registration', async () => {
  const parent = await realpath(await mkdtemp(join(tmpdir(), 'project-failure-')))
  try {
    const path = join(parent, 'folder')
    const register = vi.fn(async () => { throw new Error('registration failed') })
    const projects = new WorkspaceProjects(async () => ({ ...empty, order: [path] }), register, vi.fn())
    const create = () => projects.open({ kind: 'create', name: 'folder', parent })
    await expect(create()).rejects.toThrow('registration failed')
    await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
    await mkdir(path)
    await writeFile(join(path, 'keep'), 'original')
    await expect(create()).rejects.toMatchObject({ code: 'EEXIST' })
    expect((await stat(join(path, 'keep'))).isFile()).toBe(true)
    await rm(path, { recursive: true })
    await symlink(parent, path, 'dir')
    await expect(create()).rejects.toMatchObject({ code: 'EEXIST' })
    await expect(projects.open({ kind: 'existing', path, saved: true })).rejects.toThrow()
    expect(register).toHaveBeenCalledTimes(1)
  } finally { await rm(parent, { recursive: true, force: true }) }
})

it('does not save a partial project list when discovery stalls or a selection expires', async () => {
  const parent = await realpath(await mkdtemp(join(tmpdir(), 'project-expired-')))
  try {
    const register = vi.fn()
    const list = vi.fn().mockResolvedValue({ data: [], nextCursor: 'same' })
    const projects = new WorkspaceProjects(async () => empty, register, list)
    const create = { kind: 'create', name: 'untouched', parent } as const
    await expect(projects.open(create)).rejects.toThrow()
    await expect(projects.open(create, () => false)).rejects.toThrow()
    expect(list).toHaveBeenCalledTimes(2)
    expect(register).not.toHaveBeenCalled()
    await expect(stat(join(parent, create.name))).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { await rm(parent, { recursive: true, force: true }) }
})
