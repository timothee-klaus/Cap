// Web Push wakes this worker without an open Cap tab. No offline cache or timer.
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let payload
      try {
        payload = event.data?.json()
      } catch {
        /* Show a safe generic notification. */
      }
      if (payload?.expiresAt && payload.expiresAt <= Date.now()) return
      const url = payload?.url === '/planning' ? '/planning' : '/'
      await self.registration.showNotification(
        typeof payload?.title === 'string' ? payload.title.slice(0, 180) : 'Cap',
        {
          body:
            typeof payload?.body === 'string'
              ? payload.body.slice(0, 180)
              : 'Un rappel t’attend dans Cap.',
          tag: typeof payload?.tag === 'string' ? payload.tag.slice(0, 250) : 'cap-reminder',
          icon: '/icons/cap-192.png',
          badge: '/icons/cap-192.png',
          data: { url },
        },
      )
    })(),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const app = windows.find((client) => new URL(client.url).origin === self.location.origin)
      const path = event.notification.data?.url === '/planning' ? '/planning' : '/'
      if (app) {
        app.postMessage({ type: 'CAP_OPEN_REMINDER', url: path })
        await app.focus()
      } else await self.clients.openWindow(path)
    })(),
  )
})
