import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('preserves explicit English over a Russian default, including after reload', async () => {
  const values = new Map<string, string>()
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
  } })
  vi.stubEnv('VITE_DEFAULT_UI_LANGUAGE', 'ru')
  const { t, setUiLanguage } = await import('./useUiLanguage')
  expect(t('New chat')).toBe('Новый чат')
  expect(t('Notifications')).toBe('Уведомления')
  expect(t('Open terminal')).toBe('Открыть терминал')
  expect(t('Open chat')).toBe('Открыть чат')
  expect(t('Running')).toBe('В работе')
  expect(t('Unknown string')).toBe('Unknown string')
  setUiLanguage('en')
  vi.resetModules()
  expect((await import('./useUiLanguage')).t('New chat')).toBe('New chat')
})
