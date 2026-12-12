import { computed, onMounted, onUnmounted, ref } from 'vue'
import { t } from './useUiLanguage'

export type ThreadAlert = {
  threadId: string
  kind: 'completed' | 'approval' | 'response'
  id: string
}

const preference = 'codex-web-local.thread-notifications.v1'

function permission(): NotificationPermission | 'unsupported' {
  return typeof window !== 'undefined' && window.isSecureContext &&
    typeof window.Notification === 'function' && typeof Notification.requestPermission === 'function'
    ? Notification.permission : 'unsupported'
}

function readMode() {
  try {
    const mode = window.localStorage.getItem(preference)
    return mode === 'sound' || mode === 'silent' ? mode : 'off'
  } catch {
    return 'off'
  }
}

export function useThreadNotifications(isViewing: (id: string) => boolean, openThread: (id: string) => void) {
  const mode = ref(readMode())
  const access = ref(permission())
  const requesting = ref(false)
  const enabled = computed(() => mode.value !== 'off' && access.value === 'granted')
  const sound = computed(() => mode.value === 'sound')
  const unavailable = computed(() => {
    if (access.value === 'unsupported') return t('Requires a supported browser and HTTPS or localhost.')
    if (access.value === 'denied') return t('Allow notifications in browser settings.')
    return ''
  })

  function save(value: 'off' | 'silent' | 'sound') {
    mode.value = value
    try {
      window.localStorage.setItem(preference, value)
    } catch {
      // The preference still applies for this tab.
    }
  }

  async function toggle() {
    if (requesting.value) return
    if (enabled.value) return save('off')
    access.value = permission()
    if (access.value === 'default') {
      requesting.value = true
      try {
        access.value = await Notification.requestPermission()
      } catch {
        access.value = permission()
      } finally {
        requesting.value = false
      }
    }
    save(access.value === 'granted' ? 'silent' : 'off')
  }

  function refresh() {
    access.value = permission()
  }

  function sync(event: StorageEvent) {
    if (event.key === preference || event.key === null) {
      mode.value = readMode()
      refresh()
    }
  }

  function handleClick(event: MessageEvent) {
    if (event.data?.type === 'open-notified-thread' && typeof event.data.threadId === 'string') {
      openThread(event.data.threadId)
    }
  }

  onMounted(() => {
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', sync)
    navigator.serviceWorker?.addEventListener('message', handleClick)
  })
  onUnmounted(() => {
    window.removeEventListener('focus', refresh)
    window.removeEventListener('storage', sync)
    navigator.serviceWorker?.removeEventListener('message', handleClick)
  })

  function notify({ threadId, kind, id }: ThreadAlert) {
    if (mode.value === 'off') return
    refresh()
    if (!enabled.value || (isViewing(threadId) && document.visibilityState === 'visible' && document.hasFocus())) return
    const title = kind === 'completed' ? t('Codex reply ready')
      : kind === 'approval' ? t('Codex needs approval') : t('Codex needs a response')
    const options = { tag: `codex-${kind}-${threadId}`, silent: !sound.value }
    try {
      // The production worker coordinates tabs and supports mobile notification clicks.
      const worker = navigator.serviceWorker?.controller
      if (worker) {
        worker.postMessage({ type: 'thread-alert', threadId, title, options, id })
        return
      }
      const alert = new Notification(title, options)
      alert.onclick = () => {
        alert.close()
        openThread(threadId)
        window.focus()
      }
    } catch {
      // Notification failures must not interrupt chat synchronization.
    }
  }

  function toggleSound() {
    if (enabled.value) save(sound.value ? 'silent' : 'sound')
  }

  return { enabled, sound, unavailable, requesting, toggle, toggleSound, notify }
}
