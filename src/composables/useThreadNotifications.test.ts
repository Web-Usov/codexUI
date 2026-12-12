import { afterEach, describe, expect, it, vi } from 'vitest'
import { useThreadNotifications } from './useThreadNotifications'

vi.mock('vue', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue')>(),
  onMounted: vi.fn(),
  onUnmounted: vi.fn(),
}))

afterEach(() => vi.unstubAllGlobals())

function setup(permission: NotificationPermission = 'default') {
  const postMessage = vi.fn()
  const requestPermission = vi.fn(async () => {
    BrowserNotification.permission = 'granted'
    return 'granted'
  })
  class BrowserNotification {
    static permission = permission
    static requestPermission = requestPermission
  }
  const store = new Map<string, string>()
  vi.stubGlobal('Notification', BrowserNotification)
  vi.stubGlobal('window', {
    isSecureContext: true,
    Notification: BrowserNotification,
    localStorage: { getItem: store.get.bind(store), setItem: store.set.bind(store) },
  })
  vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage } } })
  vi.stubGlobal('document', { visibilityState: 'visible', hasFocus: () => true })
  const create = () => useThreadNotifications((id) => id === 'current', vi.fn())
  return { create, postMessage, requestPermission, BrowserNotification }
}

const alert = { threadId: 'other', kind: 'completed', id: '123' } as const

describe('browser notification preferences', () => {
  it('only prompts on opt-in and persists sound and opt-out', async () => {
    const { create, postMessage, requestPermission } = setup()
    const prefs = create()
    prefs.notify(alert)
    expect(requestPermission).not.toHaveBeenCalled()
    expect(postMessage).not.toHaveBeenCalled()
    await prefs.toggle()
    expect(requestPermission).toHaveBeenCalledOnce()
    prefs.notify(alert)
    expect(postMessage.mock.calls[0][0].options.silent).toBe(true)
    prefs.toggleSound()
    const restored = create()
    restored.notify(alert)
    expect(postMessage.mock.calls[1][0].options.silent).toBe(false)
    await restored.toggle()
    create().notify(alert)
    expect(postMessage).toHaveBeenCalledTimes(2)
  })

  it('suppresses only the visible focused chat and respects revocation', async () => {
    const { create, postMessage, BrowserNotification } = setup('granted')
    const prefs = create()
    await prefs.toggle()
    const current = { ...alert, threadId: 'current' }
    prefs.notify(current)
    expect(postMessage).not.toHaveBeenCalled()
    vi.stubGlobal('document', { visibilityState: 'hidden', hasFocus: () => false })
    prefs.notify(current)
    expect(postMessage).toHaveBeenCalledOnce()
    BrowserNotification.permission = 'denied'
    prefs.notify(alert)
    expect(postMessage).toHaveBeenCalledOnce()
    expect(prefs.enabled.value).toBe(false)
  })

  it('does not re-prompt when blocked or unavailable', async () => {
    const { create, requestPermission } = setup('denied')
    const prefs = create()
    await prefs.toggle()
    expect(prefs.unavailable.value).toContain('browser settings')
    vi.stubGlobal('window', { isSecureContext: false })
    expect(create().unavailable.value).toContain('HTTPS')
    expect(requestPermission).not.toHaveBeenCalled()
  })
})
