import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

const CHECK_INTERVAL_MS = 60 * 60 * 1000

// Actualización automática sin preguntar al usuario.
// Una PWA instalada casi nunca se cierra del todo, así que la versión nueva quedaría en espera
// por días. Aquí se descarga en segundo plano y se aplica (recargando la página) solo en un
// momento seguro, para no interrumpir una venta: cuando la app pasa a segundo plano o cuando
// no hay sesión abierta (login o catálogo público).
export function ServiceWorkerUpdater({ hasSession }: { hasSession: boolean }) {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null)
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) { if (reg) setRegistration(reg) },
  })

  // Busca versiones nuevas cada hora y cada vez que la app vuelve al primer plano.
  useEffect(() => {
    if (!registration) return
    const check = () => {
      if (document.visibilityState === 'visible' && navigator.onLine)
        void registration.update().catch(() => { /* Sin conexión: se reintenta en la próxima revisión. */ })
    }
    const timer = window.setInterval(check, CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [registration])

  // Aplica la versión descargada en cuanto sea seguro.
  useEffect(() => {
    if (!needRefresh) return
    let applied = false
    const apply = () => {
      if (applied) return
      applied = true
      void updateServiceWorker(true)
    }
    if (!hasSession || document.visibilityState === 'hidden') { apply(); return }
    const onVisibility = () => { if (document.visibilityState === 'hidden') apply() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [needRefresh, hasSession, updateServiceWorker])

  return null
}
