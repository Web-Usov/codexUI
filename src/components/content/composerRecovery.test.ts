import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { createComposerRecovery } from './composerRecovery'

const draft = {
  text: 'first prompt',
  imageUrls: ['/file/image.png'],
  skills: [{ name: 'test', path: '/test' }],
  fileAttachments: [{ label: 'test.md', path: 'test.md', fsPath: '/files/test.md' }],
}

describe('composer submission recovery', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('retains the right submission across thread creation, failure, and reload', () => {
    const recovery = createComposerRecovery()
    const first = recovery.begin('__new-thread__', draft)
    const second = recovery.begin('__new-thread__', { ...draft, text: 'second' })
    first.moveToThread('created')
    const visible = computed(() => recovery.unconfirmed('created'))
    expect(visible.value).toEqual([])
    first.complete(false)
    second.complete(true)
    expect(visible.value[0].draft).toEqual(draft)
    const reopened = createComposerRecovery()
    expect(reopened.unconfirmed('__new-thread__')).toEqual([])
    expect(reopened.unconfirmed('created')[0].draft).toEqual(draft)
    reopened.remove('created', reopened.unconfirmed('created')[0])
    expect(createComposerRecovery().unconfirmed('created')).toEqual([])
  })

  it('keeps failures isolated despite late acknowledgements and concurrent sends', () => {
    const recovery = createComposerRecovery()
    const first = recovery.begin('existing', draft)
    const second = recovery.begin('existing', { ...draft, text: 'second' })
    second.complete(false)
    first.complete(true)
    second.complete(true)
    expect(recovery.unconfirmed('existing').map(row => row.draft.text)).toEqual(['second'])
    expect(createComposerRecovery().unconfirmed('other')).toEqual([])
  })

  it('offers an interrupted send only as a manual recovery after reload', () => {
    const recovery = createComposerRecovery()
    const first = recovery.begin('existing', draft)
    expect(recovery.unconfirmed('existing')).toEqual([])
    expect(createComposerRecovery().unconfirmed('existing')[0].draft).toEqual(draft)
    first.complete(true)
    expect(createComposerRecovery().unconfirmed('existing')).toEqual([])
  })

  it('retries a move if storage has room for only one copy', () => {
    const setItem = window.sessionStorage.setItem
    const write = vi.fn(setItem).mockImplementationOnce(setItem).mockImplementationOnce(() => {
      throw new Error('QuotaExceededError')
    })
    window.sessionStorage.setItem = write
    const receipt = createComposerRecovery().begin('__new-thread__', draft)
    receipt.moveToThread('created')
    receipt.complete(false)
    expect(write).toHaveBeenCalledTimes(3)
    expect(createComposerRecovery().unconfirmed('created')[0].draft).toEqual(draft)
    expect(createComposerRecovery().unconfirmed('__new-thread__')).toEqual([])
  })

  it('keeps a failed draft in memory with storage disabled', () => {
    vi.stubGlobal('window', {})
    const recovery = createComposerRecovery()
    recovery.begin('existing', draft).complete(false)
    expect(recovery.unconfirmed('existing')[0].draft).toEqual(draft)
  })
})
