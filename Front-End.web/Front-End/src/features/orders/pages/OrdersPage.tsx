import { useCallback, useEffect, useRef, useState } from 'react'
import { DeliveryZonesDialog } from '../components/DeliveryZonesDialog'
import { OrderPushToggle } from '../components/OrderPushToggle'
import { SalesPage } from '../../sales/pages/SalesPage'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { listPendingOrders, getOrderDetail, rejectOrder } from '../api/ordersApi'
import type { OrderDetail, OrderPage, OrderSummary } from '../api/ordersApi'
import '../../sales/pages/SalesPage.css'
import '../../sales/pages/SaleListPage.css'
import './OrdersPage.css'
import { Button } from '../../../shared/ui/Button'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
const date = new Intl.DateTimeFormat('es-GT', { dateStyle: 'short', timeStyle: 'short' })
// SQL Server almacena fecha_utc; sus cadenas sin sufijo también deben interpretarse como UTC.
const formatDate = (value: string) => date.format(new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : value + 'Z'))

function OrderDialog({ order, token, onClose, onExpired, onPrepare, onRejected }: { order: OrderSummary; token: string; onClose: () => void; onExpired: () => void; onPrepare: (detail: OrderDetail) => void; onRejected: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [detail, setDetail] = useState<OrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  // Rechazar: primero se pide confirmación dentro de la ventana; no se puede deshacer.
  const [confirmingReject, setConfirmingReject] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [rejectError, setRejectError] = useState('')
  const confirmRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (confirmingReject) confirmRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [confirmingReject])
  async function reject() {
    setRejecting(true); setRejectError('')
    try { await rejectOrder(order.idPedido, token); onRejected() }
    catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired()
      else setRejectError(failure instanceof Error ? failure.message : 'No se pudo rechazar el pedido.')
    } finally { setRejecting(false) }
  }
  const rejectButton = (size?: 'sm') => <Button variant="secondary" size={size} className="orders-reject-button" disabled={rejecting}
    onClick={() => { setRejectError(''); setConfirmingReject(true) }}>Rechazar pedido</Button>
  useEffect(() => {
    const panel = dialog.current, focus = document.activeElement
    const overflow = document.body.style.overflow
    panel?.showModal(); document.body.style.overflow = 'hidden'
    return () => { panel?.close(); document.body.style.overflow = overflow; if (focus instanceof HTMLElement && focus.isConnected) focus.focus() }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(''); setDetail(null)
    void getOrderDetail(token, order.idPedido, controller.signal).then(v => { if (!controller.signal.aborted) setDetail(v) })
      .catch(failure => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onExpired()
        else setError(failure instanceof ApiError && failure.status === 404 ? 'El pedido ya no está disponible.' : failure instanceof Error ? failure.message : 'No se pudo consultar el pedido.')
      }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, order.idPedido, revision, onExpired])
  return createPortal(<dialog ref={dialog} className="sales-page sale-list-page sale-payment-dialog orders-dialog" aria-labelledby="order-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <section className="sales-card"><div className="sales-heading"><h2 id="order-title"><span className="sale-payment-client-label">Cliente</span>{order.nombreCliente}</h2>
      <Button variant="secondary" onClick={onClose} autoFocus>Cerrar</Button></div>
      {loading ? <p role="status">Cargando pedido…</p> : error ? <div role="alert"><p>{error}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button></div> : detail && <>
        <dl className="sale-payment-summary orders-contact">
          <div><dt>Fecha</dt><dd>{formatDate(detail.fechaUtc)}</dd></div><div><dt>Teléfono</dt><dd>{detail.telefono}</dd></div>
          <div><dt>Zona de entrega</dt><dd>{detail.zonaEntrega}</dd></div><div><dt>Dirección</dt><dd>{detail.direccion}</dd></div>
          {detail.referencias && <div><dt>Referencias</dt><dd>{detail.referencias}</dd></div>}
          {detail.observacion && <div><dt>Observación</dt><dd>{detail.observacion}</dd></div>}
        </dl>
        {/* Solo en el teléfono: título fijo arriba con el botón Preparar venta a la par. */}
        {confirmingReject && <div ref={confirmRef} className="orders-reject-confirm" role="alertdialog" aria-labelledby="orders-reject-title" aria-describedby="orders-reject-text">
          <strong id="orders-reject-title">¿Rechazar el pedido #{order.idPedido} de {order.nombreCliente}?</strong>
          <p id="orders-reject-text">Saldrá de los pendientes y quedará guardado como rechazado. No se puede deshacer.</p>
          {rejectError && <p role="alert" className="orders-reject-error">{rejectError}</p>}
          <div className="orders-reject-actions">
            <Button variant="secondary" disabled={rejecting} onClick={() => setConfirmingReject(false)} autoFocus>Cancelar</Button>
            <Button variant="danger" loading={rejecting} onClick={() => void reject()}>{rejecting ? 'Rechazando…' : 'Rechazar'}</Button>
          </div>
        </div>}
        <div className="orders-products-heading">
          <h3>Productos solicitados</h3>
          {detail.estado === 'Pendiente' && <div className="orders-heading-actions">{rejectButton('sm')}
            <Button variant="primary" size="sm" onClick={() => onPrepare(detail)}>Preparar venta</Button></div>}
        </div>
        <div className="sales-table-scroll orders-detail-cards" role="region" aria-label="Productos del pedido" tabIndex={0}><table>
          <caption>Productos solicitados</caption><thead><tr><th scope="col">Presentación y producto</th><th scope="col">Cantidad</th><th scope="col">Precio</th><th scope="col">Subtotal</th></tr></thead>
          <tbody>{detail.detalles.map(line => <tr key={line.idProductoPresentacion}><td data-label="Presentación y producto">{[line.nombrePresentacion, line.nombreProducto].filter(Boolean).join(' · ')}{line.componentes?.map(c => <small key={c.idProducto} style={{ display: 'block' }}>{c.nombre}: {c.cantidad} unidades</small>)}</td><td data-label="Cantidad">{line.cantidad}</td>
            <td data-label="Precio unitario" className="sale-list-money">{money.format(line.precioUnitario)}</td><td data-label="Importe" className="sale-list-money">{money.format(line.subtotal)}</td></tr>)}</tbody>
        </table></div>
        <dl className="sale-payment-summary sale-payment-totals"><div><dt>Total</dt><dd>{money.format(detail.total)}</dd></div>
          <div><dt>Estado</dt><dd><span className="sale-list-status">{detail.estado}</span></dd></div></dl>
        {detail.estado === 'Pendiente' && <div className="orders-prepare-bottom">{rejectButton()}
          <Button variant="primary" onClick={() => onPrepare(detail)}>Preparar venta</Button></div>}
      </>}
    </section>
  </dialog>, document.body)
}

export function OrdersPage() {
  const { session, logout } = useAuth()
  const token = session?.token
  const allowed = session?.user.role === 'ADMINISTRADOR'
  const [prepared, setPrepared] = useState<OrderDetail | null>(null)
  const [success, setSuccess] = useState('')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  async function copyCatalogLink() {
    try {
      await navigator.clipboard.writeText(new URL(import.meta.env.BASE_URL + 'catalogo', window.location.origin).href)
      setCopyStatus('Enlace copiado.')
    } catch {
      setCopyStatus('No se pudo copiar el enlace. Abre el catálogo y copia la dirección del navegador.')
    }
  }
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<OrderPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<OrderSummary | null>(null)
  const [zonesOpen, setZonesOpen] = useState(false)
  // Función estable: la ventana de zonas la usa como dependencia de su consulta.
  const expireSession = useCallback(() => logout('La sesión ya no es válida.'), [logout])
  // Cuando llega el aviso de un pedido nuevo con la app abierta, la lista se actualiza sola.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => { if (event.data?.tipo === 'pedido-nuevo') setRevision(v => v + 1) }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])
  useEffect(() => {
    if (!token || !allowed) return
    const controller = new AbortController()
    setLoading(true); setError('')
    void listPendingOrders(token, page, controller.signal).then(v => {
      if (controller.signal.aborted) return
      if (v.pedidos.length === 0 && page > 1) setPage(1)
      else { setData(v); setUpdatedAt(new Date()); setCopyStatus('') }
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setError(failure instanceof Error ? failure.message : 'No se pudieron cargar los pedidos.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, allowed, page, revision, logout])
  if (!allowed || !token) return null
  if (prepared) return <SalesPage key={prepared.idPedido} order={prepared}
    onCancelOrder={() => setPrepared(null)} onOrderConfirmed={() => { setPrepared(null); setSuccess('Venta registrada correctamente.'); setRevision(v => v + 1) }} />
  return <section className="sales-page sale-list-page orders-page" aria-label="Pedidos pendientes del catálogo">
    {zonesOpen && <DeliveryZonesDialog token={token} onClose={() => setZonesOpen(false)} onExpired={expireSession} />}
    {selected && <OrderDialog key={selected.idPedido} order={selected} token={token} onClose={() => setSelected(null)} onExpired={logout} onPrepare={detail => { setSelected(null); setSuccess(''); setPrepared(detail) }}
      onRejected={() => { const name = selected.nombreCliente; setSelected(null); setSuccess(`Pedido de ${name} rechazado.`); setRevision(v => v + 1) }} />}
    {success && <p role="status">{success}</p>}
    <div className="sales-card"><div className="sales-heading"><div><h2>Pendientes de aprobación</h2><p className="sale-list-description">{loading ? 'Consultando pendientes…' : error ? 'No se pudieron consultar los pendientes' : data ? (data.hayMas ? 'Más de ' : '') + ((data.pagina - 1) * data.tamanoPagina + data.pedidos.length) + (data.pagina === 1 && data.pedidos.length === 1 && !data.hayMas ? ' pendiente' : ' pendientes') : '0 pendientes'}</p></div>
      <div className="orders-heading-tools"><OrderPushToggle token={token} onExpired={expireSession} />
        <Button variant="primary" aria-haspopup="dialog" onClick={() => setZonesOpen(true)}>Zonas de entrega</Button></div></div>
      {loading ? <p role="status">Cargando pedidos…</p> : error ? <div role="alert"><p>{error}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button></div> : !data?.pedidos.length ?
        <div className="orders-empty-state">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m4 4-3 10v6h22v-6L20 4Z" /><path d="M1 14h6l2 3h6l2-3h6" />
          </svg>
          <h3>Todo al día</h3>
          <p>No hay pedidos esperando aprobación. Los nuevos pedidos del catálogo aparecerán aquí.</p>
          {updatedAt && <small>Última actualización: <time dateTime={updatedAt.toISOString()}>{updatedAt.toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' })}</time></small>}
          <Button variant="secondary" className="orders-copy-link" onClick={() => void copyCatalogLink()}>Copiar enlace del catálogo</Button>
          {copyStatus && <p role="status">{copyStatus}</p>}
        </div> : <div className="sales-table-scroll orders-list-cards" role="region" aria-label="Listado de pedidos" tabIndex={0}>
          <table><caption>Selecciona un pedido para consultar sus productos y datos de entrega.</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Cliente</th><th scope="col">Teléfono</th><th scope="col">Zona</th><th scope="col" className="sale-list-money">Total</th><th scope="col">Estado</th></tr></thead>
            <tbody>{data.pedidos.map(order => <tr key={order.idPedido} className="sale-list-row" tabIndex={0} aria-label={'Consultar pedido de ' + order.nombreCliente}
              aria-haspopup="dialog" onClick={() => setSelected(order)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(order) } }}>
              <td data-label="Fecha" className="sale-list-nowrap">{formatDate(order.fechaUtc)}</td><td data-label="Cliente">{order.nombreCliente}</td><td data-label="Teléfono">{order.telefono}</td><td data-label="Zona">{order.zonaEntrega}</td><td data-label="Total" className="sale-list-money">{money.format(order.total)}</td><td data-label="Estado"><span className="sale-list-status">{order.estado}</span></td>
            </tr>)}</tbody></table>
        </div>}
      {!loading && !error && !!data?.pedidos.length && (page > 1 || data.hayMas) && <nav className="sales-history-pagination" aria-label="Páginas de pedidos"><Button variant="secondary" disabled={loading || page === 1} onClick={() => setPage(v => v - 1)}>Anterior</Button>
        <span role="status">Página {page}</span><Button variant="secondary" disabled={loading || !!error || !data?.hayMas} onClick={() => setPage(v => v + 1)}>Siguiente</Button></nav>}
    </div>
  </section>
}
