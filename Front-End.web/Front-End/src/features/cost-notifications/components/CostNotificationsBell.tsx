import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { COST_NOTIFICATIONS_EVENT, deleteCostNotification, formatCostChange, listCostNotifications } from '../api/costNotificationsApi'
import type { CostNotification } from '../api/costNotificationsApi'
import './CostNotificationsBell.css'
import { Button } from '../../../shared/ui/Button'


export function CostNotificationsBell({ onEdit }: { onEdit: (productId: number) => void }) {
  const { session, logout } = useAuth()
  const token = session?.user.role === 'ADMINISTRADOR' ? session.token : undefined
  const [items, setItems] = useState<CostNotification[]>([])
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const refresh = () => setRevision(value => value + 1)
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener(COST_NOTIFICATIONS_EVENT, refresh)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener(COST_NOTIFICATIONS_EVENT, refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    listCostNotifications(token, controller.signal).then(result => {
      if (!controller.signal.aborted) { setItems(result); setError('') }
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setError('No se pudieron actualizar los avisos.')
    })
    return () => controller.abort()
  }, [token, revision, logout])
  useEffect(() => { if (open) dialog.current?.showModal() }, [open])
  if (!token) return null

  async function remove(item: CostNotification) {
    if (!token || deleting !== null) return
    setDeleting(item.idNotificacion); setError('')
    try {
      await deleteCostNotification(token, item)
      setItems(current => current.filter(n => n.idNotificacion !== item.idNotificacion))
      setRevision(value => value + 1)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setError('No se pudo eliminar el aviso. Inténtalo de nuevo.')
    } finally { setDeleting(null) }
  }
  const label = items.length ? `Cambios de costo: ${items.length} sin revisar` : 'Cambios de costo: sin avisos'
  return <>
    <button type="button" className="cost-bell" aria-label={label} title="Cambios de costo" aria-haspopup="dialog"
      onClick={() => { setOpen(true); setRevision(value => value + 1) }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" />
      </svg>
      {items.length > 0 && <span className="cost-bell-count" aria-hidden="true">{items.length > 99 ? '99+' : items.length}</span>}
    </button>
    {open && createPortal(<dialog ref={dialog} className="cost-panel" aria-labelledby="cost-panel-title" onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="cost-panel-body">
        <header><h2 id="cost-panel-title">Cambios de costo</h2>
          <button type="button" className="cost-panel-close icon-btn" aria-label="Cerrar avisos" onClick={() => dialog.current?.close()}>×</button></header>
        {error && <p role="alert" className="cost-panel-error">{error}</p>}
        {!items.length && !error && <p className="cost-panel-empty">No hay cambios de costo por revisar.</p>}
        <ul>{items.map(item => {
          const up = item.costoNuevo > item.costoAnterior
          const [before, after] = formatCostChange(item.costoAnterior, item.costoNuevo)
          return <li key={item.idNotificacion}>
            <p><strong>{item.producto}</strong> <span className={up ? 'cost-up' : 'cost-down'}>{up ? '↑ subió' : '↓ bajó'}</span> de{' '}
              {before} a <strong>{after}</strong> por unidad</p>
            <div className="cost-actions">
              <Button variant="primary" size="sm" className="cost-edit" aria-label={`Editar precios de ${item.producto}`}
                onClick={() => { dialog.current?.close(); onEdit(item.idProducto) }}>Editar precios</Button>
              <Button variant="secondary" size="sm" disabled={deleting !== null} aria-label={`Eliminar aviso de ${item.producto}`}
                onClick={() => void remove(item)}>{deleting === item.idNotificacion ? 'Eliminando…' : 'Eliminar'}</Button>
            </div>
          </li>
        })}</ul>
      </div>
    </dialog>, document.body)}
  </>
}
