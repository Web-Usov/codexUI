const CACHE_NAME = 'codexweb-shell-v2'
const APP_SHELL_PATHS = ['/', '/manifest.webmanifest']
const STATIC_DESTINATIONS = new Set(['document', 'script', 'style', 'image', 'font'])
const BYPASS_PREFIXES = ['/codex-api/', '/codex-local-image', '/codex-local-file', '/codex-local-browse/', '/codex-local-edit/']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_PATHS)),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request))
    return
  }

  if (request.destination === 'script' || request.destination === 'style') {
    event.respondWith(networkFirstStatic(request))
    return
  }

  if (STATIC_DESTINATIONS.has(request.destination) || url.pathname === '/manifest.webmanifest') {
    event.respondWith(staleWhileRevalidate(request))
  }
})

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    cache.put('/', response.clone())
    return response
  } catch {
    return (await cache.match('/')) || Response.error()
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  const networkPromise = fetch(request)
    .then((response) => {
      if (response.ok) {
        cache.put(request, response.clone())
      }
      return response
    })
    .catch(() => null)

  if (cached) {
    return cached
  }

  const response = await networkPromise
  return response || Response.error()
}

async function networkFirstStatic(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response.ok) {
      cache.put(request, response.clone())
      return response
    }
    return (await cache.match(request)) || response
  } catch {
    return (await cache.match(request)) || Response.error()
  }
}

// Only live tabs produce these events. No push subscription or chat content is needed.
const recentAlerts = new Set()
self.addEventListener('message', (event) => {
  const message = event.data
  if (message?.type !== 'thread-alert' || !message.threadId || !event.source) return
  event.waitUntil(showThreadAlert(event.source.id, message))
})

async function showThreadAlert(clientId, { threadId, title, options, id }) {
  // Let the focused app decide whether the user is already reading this thread.
  const windows = await self.clients.matchAll({ type: 'window' })
  if (windows.some((client) => client.focused && client.visibilityState === 'visible' && client.id !== clientId)) return
  const key = JSON.stringify([options.tag, id])
  if (recentAlerts.has(key)) return
  recentAlerts.add(key)
  if (recentAlerts.size > 100) recentAlerts.delete(recentAlerts.values().next().value)
  try {
    await self.registration.showNotification(title, {
      tag: options.tag, silent: options.silent, data: { threadId, clientId },
    })
  } catch {
    recentAlerts.delete(key)
  }
}

self.addEventListener('notificationclick', (event) => {
  const { threadId, clientId } = event.notification.data || {}
  if (!threadId) return
  event.notification.close()
  event.waitUntil(openNotifiedThread(threadId, clientId))
})

async function openNotifiedThread(threadId, clientId) {
  const client = await self.clients.get(clientId)
  if (client) {
    client.postMessage({ type: 'open-notified-thread', threadId })
    if (!client.focused) await client.focus()
  } else {
    await self.clients.openWindow('/#/thread/' + encodeURIComponent(threadId))
  }
}
