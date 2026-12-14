import { requestJson } from '../../../shared/api/httpClient'

// Estado de los avisos de pedidos nuevos en este navegador.
export type PushStatus = 'unsupported' | 'install-ios' | 'denied' | 'off' | 'on'

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

// El service worker solo existe en la versión publicada (no en `npm run dev`).
async function registration() {
  const current = await navigator.serviceWorker.getRegistration()
  return current ? navigator.serviceWorker.ready : null
}

export async function getPushStatus(): Promise<PushStatus> {
  // En iPhone los avisos solo funcionan con la app agregada a la pantalla de inicio.
  if (!pushSupported()) return isIos() && !isInstalled() ? 'install-ios' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await registration()
  if (!reg) return 'unsupported'
  const subscription = await reg.pushManager.getSubscription()
  return subscription && Notification.permission === 'granted' ? 'on' : 'off'
}

function base64UrlToBytes(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0))
}

async function saveSubscription(subscription: PushSubscription, token: string, test: boolean) {
  const json = subscription.toJSON()
  await requestJson('/notificaciones-push/suscripcion' + (test ? '?prueba=true' : ''), {
    method: 'POST', token, body: { endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth },
  })
}

// Pide permiso, suscribe este navegador y lo guarda en el servidor (que manda un aviso de prueba).
export async function enablePush(token: string): Promise<PushStatus> {
  const reg = await registration()
  if (!reg) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const value = await requestJson('/notificaciones-push/clave-publica', { token })
  const key = typeof value === 'object' && value !== null && 'clavePublica' in value ? value.clavePublica : null
  if (typeof key !== 'string' || !key) throw new Error('No se pudo preparar los avisos.')
  let subscription = await reg.pushManager.getSubscription()
  // Si cambiaron las claves del servidor, la suscripción vieja ya no sirve.
  if (subscription) await subscription.unsubscribe()
  subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) })
  await saveSubscription(subscription, token, true)
  return 'on'
}

export async function disablePush(token: string): Promise<PushStatus> {
  const reg = await registration()
  const subscription = await reg?.pushManager.getSubscription()
  if (subscription) {
    await requestJson('/notificaciones-push/suscripcion/eliminar', { method: 'POST', token, body: { endpoint: subscription.endpoint } })
      .catch(() => { /* Aunque falle, se cancela en el navegador y el servidor la borra en el siguiente envío. */ })
    await subscription.unsubscribe()
  }
  return 'off'
}

// Al abrir la página se vuelve a registrar en silencio: así queda a nombre de quien inició sesión.
export async function refreshPush(token: string) {
  const reg = await registration()
  const subscription = await reg?.pushManager.getSubscription()
  if (subscription && Notification.permission === 'granted') await saveSubscription(subscription, token, false)
}
