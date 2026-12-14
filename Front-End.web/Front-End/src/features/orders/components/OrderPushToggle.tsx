import { useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { Button } from '../../../shared/ui/Button'
import { disablePush, enablePush, getPushStatus, refreshPush, type PushStatus } from '../api/pushApi'

const hints: Partial<Record<PushStatus, string>> = {
  'install-ios': 'En iPhone, primero agrega la app a la pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.',
  denied: 'Los avisos están bloqueados. Permítelos en la configuración del navegador para este sitio.',
  unsupported: 'Este navegador no puede recibir avisos. Usa Chrome en el teléfono o la app instalada.',
}

// Activa en este teléfono o computadora los avisos de pedidos nuevos del catálogo.
export function OrderPushToggle({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    void getPushStatus().then(value => {
      if (!active) return
      setStatus(value)
      if (value === 'on') void refreshPush(token).catch(() => { /* Se reintenta la próxima vez que abra la página. */ })
    }).catch(() => { if (active) setStatus('unsupported') })
    return () => { active = false }
  }, [token])

  async function toggle() {
    setBusy(true); setMessage('')
    try {
      const next = status === 'on' ? await disablePush(token) : await enablePush(token)
      setStatus(next)
      setMessage(next === 'on' ? 'Avisos activados. Te llegará uno de prueba.' : next === 'off' && status === 'on' ? 'Avisos desactivados en este dispositivo.' : hints[next] ?? '')
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired()
      else setMessage(failure instanceof Error && failure.message ? failure.message : 'No se pudieron activar los avisos.')
    } finally { setBusy(false) }
  }

  if (status === null) return null
  const blocked = status === 'unsupported' || status === 'install-ios' || status === 'denied'
  return <div className="orders-push">
    <Button variant="secondary" className={status === 'on' ? 'orders-push-on' : undefined} loading={busy} aria-pressed={status === 'on'}
      onClick={() => blocked ? setMessage(hints[status] ?? '') : void toggle()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        {status !== 'on' && <path d="m2 2 20 20" />}
      </svg>
      {status === 'on' ? 'Avisos activados' : 'Activar avisos'}
    </Button>
    {message && <p role="status" className="orders-push-message">{message}</p>}
  </div>
}
