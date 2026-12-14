// Avisos de pedidos nuevos. Lo carga el service worker generado (vite.config.ts → workbox.importScripts).
self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = {} }
  const title = typeof data.titulo === 'string' ? data.titulo : 'Nuevo pedido'
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: typeof data.cuerpo === 'string' ? data.cuerpo : '',
      tag: typeof data.etiqueta === 'string' ? data.etiqueta : 'pedido',
      renotify: true,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      data: { url: typeof data.url === 'string' ? data.url : '/' },
    })
    // Si la app está abierta, la lista de pedidos se actualiza sola.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) client.postMessage({ tipo: 'pedido-nuevo' })
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = windows.find(client => new URL(client.url).origin === url.origin)
    if (open) {
      open.postMessage({ tipo: 'abrir-seccion', seccion: url.searchParams.get('seccion') })
      return open.focus()
    }
    return self.clients.openWindow(url.href)
  })())
})
