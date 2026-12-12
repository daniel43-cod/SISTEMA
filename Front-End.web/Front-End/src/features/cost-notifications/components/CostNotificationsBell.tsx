import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { COST_NOTIFICATIONS_EVENT, deleteCostNotification, formatCostChange, formatPrice, formatUnitCost, listCostNotifications, minimumPrice } from '../api/costNotificationsApi'
import type { CostNotification } from '../api/costNotificationsApi'
import { deleteStockNotification, describeStock, listStockNotifications } from '../api/stockNotificationsApi'
import type { StockNotification } from '../api/stockNotificationsApi'
import './CostNotificationsBell.css'
import { Button } from '../../../shared/ui/Button'

// Una sola campana para los avisos del administrador: cambios de costo y stock bajo o agotado.
export function CostNotificationsBell({ onEdit, onViewInventory }: {
  onEdit: (productId: number) => void
  onViewInventory: (productName: string) => void
}) {
  const { session, logout } = useAuth()
  const token = session?.user.role === 'ADMINISTRADOR' ? session.token : undefined
  const [items, setItems] = useState<CostNotification[]>([])
  const [stockItems, setStockItems] = useState<StockNotification[]>([])
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [open, setOpen] = useState(false)
  // Costo y stock son tablas distintas: los id pueden repetirse, por eso la clave lleva el tipo.
  const [deleting, setDeleting] = useState<string | null>(null)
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
    // Si una lista falla, la otra se sigue mostrando.
    void Promise.allSettled([listCostNotifications(token, controller.signal), listStockNotifications(token, controller.signal)])
      .then(([cost, stock]) => {
        if (controller.signal.aborted) return
        if (cost.status === 'fulfilled') setItems(cost.value)
        if (stock.status === 'fulfilled') setStockItems(stock.value)
        const failures = [cost, stock].flatMap(result => result.status === 'rejected' ? [result.reason] : [])
        if (failures.some(failure => failure instanceof ApiError && failure.status === 401)) logout('La sesión ya no es válida.')
        else setError(failures.length ? 'No se pudieron actualizar los avisos.' : '')
      })
    return () => controller.abort()
  }, [token, revision, logout])
  useEffect(() => { if (open) dialog.current?.showModal() }, [open])
  if (!token) return null

  async function remove(key: string, action: () => Promise<void>, onRemoved: () => void) {
    if (deleting !== null) return
    setDeleting(key); setError('')
    try {
      await action()
      onRemoved()
      setRevision(value => value + 1)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setError('No se pudo eliminar el aviso. Inténtalo de nuevo.')
    } finally { setDeleting(null) }
  }
  const removeCost = (item: CostNotification) => void remove('costo-' + item.idNotificacion,
    () => deleteCostNotification(token, item),
    () => setItems(current => current.filter(n => n.idNotificacion !== item.idNotificacion)))
  const removeStock = (item: StockNotification) => void remove('stock-' + item.idNotificacion,
    () => deleteStockNotification(token, item),
    () => setStockItems(current => current.filter(n => n.idNotificacion !== item.idNotificacion)))

  const total = items.length + stockItems.length
  const label = total ? `Avisos: ${total} sin revisar` : 'Avisos: sin pendientes'
  return <>
    <button type="button" className="cost-bell" aria-label={label} title="Avisos" aria-haspopup="dialog"
      onClick={() => { setOpen(true); setRevision(value => value + 1) }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" />
      </svg>
      {total > 0 && <span className="cost-bell-count" aria-hidden="true">{total > 99 ? '99+' : total}</span>}
    </button>
    {open && createPortal(<dialog ref={dialog} className="cost-panel" aria-labelledby="cost-panel-title" onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="cost-panel-body">
        <header><h2 id="cost-panel-title">Avisos</h2>
          <button type="button" className="cost-panel-close icon-btn" aria-label="Cerrar avisos" onClick={() => dialog.current?.close()}>×</button></header>
        {error && <p role="alert" className="cost-panel-error">{error}</p>}

        <section aria-labelledby="cost-section-title">
          <h3 id="cost-section-title" className="cost-panel-section">Cambios de costo{items.length > 0 && <span>{items.length}</span>}</h3>
          {!items.length && <p className="cost-panel-empty">No hay cambios de costo por revisar.</p>}
          <ul>{items.map(item => {
            const up = item.costoNuevo > item.costoAnterior
            const [before, after] = formatCostChange(item.costoAnterior, item.costoNuevo)
            const below = item.precios.filter(p => p.bajoCosto)
            return <li key={item.idNotificacion}>
              {/* Sin cambio de costo (p. ej. primera compra) el aviso existe solo por precios bajo el costo. */}
              {item.costoNuevo !== item.costoAnterior
                ? <p><strong>{item.producto}</strong> <span className={up ? 'cost-up' : 'cost-down'}>{up ? '↑ subió' : '↓ bajó'}</span> de{' '}
                  {before} a <strong>{after}</strong> por unidad</p>
                : <p><strong>{item.producto}</strong> · costo <strong>{formatUnitCost(item.costoPromedio)}</strong> por unidad</p>}
              {below.length > 0 && <ul className="cost-below" aria-label={`Precios bajo el costo de ${item.producto}`}>
                {below.map(p => <li key={p.presentacion + p.unidades}>
                  ⚠ {p.presentacion} ({p.unidades} u.): precio {formatPrice(p.precio)}, mínimo <strong>{formatPrice(minimumPrice(item.costoPromedio, p.unidades))}</strong>
                </li>)}
              </ul>}
              <div className="cost-actions">
                <Button variant="primary" size="sm" className="cost-edit" aria-label={`Editar precios de ${item.producto}`}
                  onClick={() => { dialog.current?.close(); onEdit(item.idProducto) }}>Editar precios</Button>
                <Button variant="secondary" size="sm" disabled={deleting !== null} aria-label={`Eliminar aviso de costo de ${item.producto}`}
                  onClick={() => removeCost(item)}>{deleting === 'costo-' + item.idNotificacion ? 'Eliminando…' : 'Eliminar'}</Button>
              </div>
            </li>
          })}</ul>
        </section>

        <section aria-labelledby="stock-section-title">
          <h3 id="stock-section-title" className="cost-panel-section">Stock bajo / agotado{stockItems.length > 0 && <span>{stockItems.length}</span>}</h3>
          {!stockItems.length && <p className="cost-panel-empty">No hay productos con stock bajo o agotado por revisar.</p>}
          <ul>{stockItems.map(item => <li key={item.idNotificacion}>
            <p><strong>{item.producto}</strong>{' '}
              <span className={item.agotado ? 'stock-out' : 'stock-low'}>{item.agotado ? 'Agotado' : 'Stock bajo'}</span><br />
              {describeStock(item)}</p>
            <div className="cost-actions">
              <Button variant="primary" size="sm" aria-label={`Ver ${item.producto} en inventario`}
                onClick={() => { dialog.current?.close(); onViewInventory(item.producto) }}>Ver en Inventario</Button>
              <Button variant="secondary" size="sm" disabled={deleting !== null} aria-label={`Eliminar aviso de stock de ${item.producto}`}
                onClick={() => removeStock(item)}>{deleting === 'stock-' + item.idNotificacion ? 'Eliminando…' : 'Eliminar'}</Button>
            </div>
          </li>)}</ul>
        </section>
      </div>
    </dialog>, document.body)}
  </>
}
