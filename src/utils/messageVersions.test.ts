import { afterEach, expect, it, vi } from 'vitest'
import { linkMessageVersion, loadMessageVersions } from './messageVersions'

afterEach(() => { vi.unstubAllGlobals() })

it('keeps separate versions for each turn across reloads without persisting message bodies', () => {
  let raw = ''
  vi.stubGlobal('window', { localStorage: {
    getItem: () => raw, setItem: (_key: string, value: string) => { raw = value },
  } })
  linkMessageVersion([], 'one', 'two', 0)
  linkMessageVersion(loadMessageVersions(), 'two', 'next', 4)
  linkMessageVersion(loadMessageVersions(), 'two', 'three', 0)
  expect(loadMessageVersions()).toEqual([
    { turnIndex: 4, threads: ['two', 'next'] },
    { turnIndex: 0, threads: ['one', 'two', 'three'] },
  ])
})

it('retains links in memory if browser storage is disabled', () => {
  expect(linkMessageVersion(loadMessageVersions(), 'one', 'two', 1)).toEqual([
    { turnIndex: 1, threads: ['one', 'two'] },
  ])
})
