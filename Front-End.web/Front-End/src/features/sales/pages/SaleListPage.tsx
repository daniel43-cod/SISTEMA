import { listUsers } from '../../users/api/usersApi'
import { lastSevenSaleDays } from '../utils/saleDateRange'
import { SalePaymentForm } from './SalePaymentForm'
import { useCallback, useEffect, useRef, useState } from 'react'
import { TicketPosDialog } from '../components/TicketPosDialog'
import { WhatsAppIcon, WhatsAppReceiptDialog } from '../components/WhatsAppReceipt'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { loadSaleSummary } from '../api/saleSummaryApi'
import { loadSaleHistory } from '../api/salesApi'
import { loadFelStatuses } from '../api/felApi'
import type { FelListStatus } from '../api/felApi'
import { felStatusView } from '../utils/felStatusView'
import type { SaleHistory } from '../api/salesApi'

import './SalesPage.css'
import './SaleListPage.css'
import './SaleListMobile.css'
import { Button } from '../../../shared/ui/Button'
import { titleCase } from '../../../shared/text/titleCase'
import { FEL_HABILITADO } from '../../../shared/config/features'

function SaleFelBadge({ status, loading }: { status?: FelListStatus; loading: boolean }) {
  const view = felStatusView(status, loading)
  return <span className={'sale-fel-status is-' + view.tone} title={'Facturación FEL: ' + view.label}>{view.label}</span>
}

// Tabla de PC: la certificación solo se marca cuando aporta algo (certificada, rechazada, en proceso…).
function SaleFelMark({ status, loading }: { status?: FelListStatus; loading: boolean }) {
  const view = felStatusView(status, loading)
  if (view.tone === 'not-certified' || (view.tone === 'unknown' && !loading)) return null
  const label = view.tone === 'certified' ? (status?.ambiente === 'PRUEBAS' ? 'FEL prueba' : 'FEL') : view.label
  return <span className={'sale-fel-mark is-' + view.tone} title={'Facturación FEL: ' + view.label}>{view.tone === 'certified' && <span aria-hidden="true">✓ </span>}{label}</span>
}
const timeFormat = new Intl.DateTimeFormat('es-GT', { hour: '2-digit', minute: '2-digit', hour12: true })
const saleTime = (value: string) => Number.isNaN(Date.parse(value)) ? '—' : timeFormat.format(new Date(value))
/** Iniciales del cliente para el círculo de las tarjetas del teléfono (solo pantalla). */
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]!.toUpperCase()).join('') || '?'

function SaleReceiptActions({saleId,disabled,onPrint,onShare}:{saleId:number;disabled:boolean;onPrint:(id:number)=>void;onShare:(id:number)=>void}) {
  return <div className="sale-receipt-direct-actions" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    <button type="button" className="sale-direct-whatsapp" disabled={disabled} aria-haspopup="dialog" aria-label={`Compartir venta ${saleId} por WhatsApp`} title="Compartir por WhatsApp" onClick={()=>onShare(saleId)}><WhatsAppIcon /></button>
    <button type="button" className="sale-direct-print" disabled={disabled} aria-haspopup="dialog" aria-label={`Imprimir venta ${saleId}`} title="Imprimir ticket" onClick={()=>onPrint(saleId)}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6zM18 12h.01"/></svg></button>
  </div>
}

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })

export function SaleListPage({ toolbarTarget }: { toolbarTarget?: HTMLDivElement | null } = {}) {
  const { session, logout } = useAuth()
  const token = session?.token
  const isAdmin = session?.user.role === 'ADMINISTRADOR'
  const dateLimits = lastSevenSaleDays()
  const [range, setRange] = useState<{ desde: string; hasta: string }>()
  const [selectedDate, setSelectedDate] = useState('')
  const [userId, setUserId] = useState('')
  const [desktopView, setDesktopView] = useState(() => window.matchMedia('(min-width: 801px)').matches)
  const [desktopSearch, setDesktopSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [desktopStatus, setDesktopStatus] = useState<'all' | 'pendientes' | 'pagadas'>('all')
  const [saleCount, setSaleCount] = useState<number | null>(null)
  const [receivable, setReceivable] = useState<number | null>(null)
  const [receivableVisible, setReceivableVisible] = useState(false)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 801px)')
    const update = () => { setDesktopView(media.matches); setPage(1) }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => { setAppliedSearch(desktopSearch.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(timer)
  }, [desktopSearch])
  const [users, setUsers] = useState<{ id: number; name: string }[]>([])
  const [usersLoading, setUsersLoading] = useState(false)
  const [usersError, setUsersError] = useState('')
  const [selected, setSelected] = useState<SaleHistory | null>(null)
  const [printSaleId, setPrintSaleId] = useState<number | null>(null)
  const [shareSaleId, setShareSaleId] = useState<number | null>(null)
  const printUnauthorized = useCallback(() => logout('La sesión ya no es válida.'), [logout])

  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [revision, setRevision] = useState(0)
  const [rows, setRows] = useState<SaleHistory[]>([])
  const [felStatuses, setFelStatuses] = useState<Record<number, FelListStatus>>({})
  const [felStatusesLoading, setFelStatusesLoading] = useState(false)
  const [felStatusesError, setFelStatusesError] = useState(false)
  const [felRevision, setFelRevision] = useState(0)
  const [salesVisible, setSalesVisible] = useState(false)
  const [salesTotal, setSalesTotal] = useState<number | null>(null)
  const [profitTotal, setProfitTotal] = useState<number | null>(null)
  const [profitVisible, setProfitVisible] = useState(false)
  const [hasNext, setHasNext] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mobileStatus, setMobileStatus] = useState<'all' | 'pending' | 'paid'>('all')
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [mobileSearch, setMobileSearch] = useState('')
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const mobileFiltersDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!mobileFiltersOpen || desktopView) return
    const dialog = mobileFiltersDialog.current
    const trigger = document.activeElement
    const overflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog?.close(); document.body.style.overflow = overflow
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [mobileFiltersOpen, desktopView])
  const mobileRows = rows.filter(sale =>
    (mobileStatus === 'all' || (mobileStatus === 'paid' ? sale.saldo_pendiente === 0 : sale.saldo_pendiente > 0)) &&
    (!mobileSearch.trim() || `${sale.cliente} ${sale.id_ventas} ${sale.usuario}`.toLocaleLowerCase().includes(mobileSearch.trim().toLocaleLowerCase())))

  useEffect(() => {
    if (!token || !isAdmin) return
    const controller = new AbortController()
    setUsersLoading(true); setUsersError('')
    void listUsers(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setUsers(result.map(u => ({ id: u.id_usuario, name: (u.nombre + ' ' + u.apellido).trim() + ' (' + u.usuario + ')' + (u.estado ? '' : ' · Inactivo') })))
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setUsersError(failure instanceof Error ? failure.message : 'No se pudieron cargar los usuarios.')
    }).finally(() => { if (!controller.signal.aborted) setUsersLoading(false) })
    return () => controller.abort()
  }, [token, isAdmin, revision, logout])

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    setLoading(true); setError(''); setRows([]); setHasNext(false); setProfitTotal(null); setSalesTotal(null); setSaleCount(null); setReceivable(null); setPendingCount(null)
    async function load() {
      try {
        if (isAdmin) {
          const summary = await loadSaleSummary(token!, page, pageSize, range, userId ? Number(userId) : undefined, controller.signal, desktopView ? { search: appliedSearch, status: desktopStatus === 'all' ? undefined : desktopStatus } : undefined)
          if (controller.signal.aborted) return
          if (summary.items.length === 0 && page > 1) { setPage(1); return }
          setRows(summary.items); setHasNext(summary.hayMas); setProfitTotal(summary.gananciaTotal); setSalesTotal(summary.totalVentas); setSaleCount(summary.totalRegistros); setReceivable(summary.totalPorCobrar); setPendingCount(summary.cantidadPendientes)
          return
        }
        const result = await loadSaleHistory(token!, controller.signal, page, isAdmin ? range : undefined, isAdmin && userId ? Number(userId) : undefined, pageSize)
        // La API devuelve un arreglo sin total; consultar la siguiente página evita
        // habilitar Siguiente cuando la última página tiene exactamente el tamaño de página.
        const next = result.length === pageSize ? await loadSaleHistory(token!, controller.signal, page + 1, isAdmin ? range : undefined, isAdmin && userId ? Number(userId) : undefined, pageSize) : []
        if (controller.signal.aborted) return
        if (result.length === 0 && page > 1) { setPage(1); return }
        setRows(result); setHasNext(next.length > 0)
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
        else setError(failure instanceof Error ? failure.message : 'No se pudieron cargar las ventas.')
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [token, page, revision, logout, range, isAdmin, userId, pageSize, desktopView, appliedSearch, desktopStatus])

  useEffect(() => {
    const controller = new AbortController()
    setFelStatuses({}); setFelStatusesError(false)
    // Sin certificación por ahora: no se consultan ni se muestran los estados FEL.
    if (!FEL_HABILITADO || !token || !rows.length) { setFelStatusesLoading(false); return () => controller.abort() }
    setFelStatusesLoading(true)
    void loadFelStatuses(rows.map(sale => sale.id_ventas), token, controller.signal).then(result => {
      if (!controller.signal.aborted) setFelStatuses(Object.fromEntries(result.map(status => [status.id_venta, status])))
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setFelStatusesError(true)
    }).finally(() => { if (!controller.signal.aborted) setFelStatusesLoading(false) })
    return () => controller.abort()
  }, [rows, token, logout, felRevision])

  function desktopAmount(value: number | null, visible: boolean, toggle: () => void, label: string) {
    return <div className="sale-desktop-amount">
      <strong>{visible ? value === null ? '—' : money.format(value) : 'Q ••••••'}</strong>
      <button type="button" aria-label={(visible ? 'Ocultar ' : 'Mostrar ') + label} aria-pressed={visible} onClick={toggle}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
          {!visible && <path d="m3 3 18 18" />}
        </svg>
      </button>
    </div>
  }
  // Ícono del mensaje de lista vacía (solo se ve en el teléfono).
  const emptyIcon = <svg className="sale-list-empty-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2Z" /><path d="M9 7h6M9 11h6M9 15h3" />
  </svg>
  const mobileToolbar = (
<div className="sale-mobile-toolbar">
        {/* El buscador se abre en la barra, en lugar del título; la lupa pasa a ×, que cierra y borra lo escrito. */}
        {mobileSearchOpen
          ? <label className="sale-mobile-search-bar"><span className="sr-only">Buscar en esta página</span><input type="search" autoFocus placeholder="Cliente, número o responsable" value={mobileSearch} onChange={event => setMobileSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setMobileSearchOpen(false); setMobileSearch('') } }} /></label>
          : <h2>Ventas</h2>}
        <button type="button" className={mobileSearchOpen ? 'sale-mobile-icon sale-mobile-search-close' : 'sale-mobile-icon'} aria-label={mobileSearchOpen ? 'Cerrar búsqueda' : 'Buscar ventas en esta página'} aria-expanded={mobileSearchOpen} onClick={() => { if (mobileSearchOpen) setMobileSearch(''); setMobileSearchOpen(value => !value) }}>
          {mobileSearchOpen
            ? <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            : <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></svg>}
        </button>
        {isAdmin && <button type="button" className="sale-mobile-icon sale-mobile-user-filter" aria-label="Filtrar ventas por usuario y fecha" aria-expanded={mobileFiltersOpen} onClick={() => setMobileFiltersOpen(value => !value)}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 5h18M6 11h12M9 17h6" /></svg>
          <span>{Number(!!userId) + Number(!!range)}</span>
        </button>}
      </div>
  )
  return <section className="sales-page sale-list-page sale-list-view" aria-label={isAdmin && range ? 'Historial de ventas por fechas' : 'Ventas de la caja abierta'}>
    {success && <p role="status">{success}</p>}
    {printSaleId !== null && <TicketPosDialog key={printSaleId} saleId={printSaleId} token={token ?? ''} onClose={()=>setPrintSaleId(null)} onUnauthorized={printUnauthorized} />}
    {shareSaleId !== null && <WhatsAppReceiptDialog key={shareSaleId} saleId={shareSaleId} mode="historial" showCertification={false} onClose={()=>setShareSaleId(null)} />}

    {selected && <SalePaymentForm key={selected.id_ventas} sale={selected} onSaving={setSaving}
      onClose={() => { setSelected(null); setRevision(v => v + 1) }}
      onPaid={() => { setSuccess('Abono registrado correctamente.'); setSelected(null); setRevision(v => v + 1) }} />}
    <div className="sales-card">

      {isAdmin && <div className="sale-desktop-dashboard">
        <div className="sale-desktop-metrics">
          <article><span>Total de ventas</span>{desktopAmount(salesTotal, salesVisible, () => setSalesVisible(v => !v), 'total de ventas')}<small>{saleCount === null ? '—' : saleCount + (saleCount === 1 ? ' venta' : ' ventas')}</small></article>
          <article><span>Ganancia total</span>{desktopAmount(profitTotal, profitVisible, () => setProfitVisible(v => !v), 'ganancia total')}<small>{salesVisible && profitVisible && salesTotal !== null && profitTotal !== null && salesTotal > 0 ? Math.round(profitTotal / salesTotal * 100) + ' % de margen' : 'Margen —'}</small></article>
          <article className="sale-desktop-receivable"><span>Por cobrar</span>{desktopAmount(receivable, receivableVisible, () => setReceivableVisible(v => !v), 'total por cobrar')}<small>{pendingCount === null ? '—' : pendingCount + (pendingCount === 1 ? ' venta con saldo' : ' ventas con saldo')}</small></article>
        </div>
        <div className="sale-desktop-filters">
          <label className="sale-desktop-search">Buscar<input type="search" placeholder="Cliente o número de venta" maxLength={100} value={desktopSearch} onChange={e => setDesktopSearch(e.target.value)} /></label>
          <label>Filtrar ventas<select value={desktopStatus} disabled={saving} onChange={e => {
            setDesktopStatus(e.target.value as 'all' | 'pendientes' | 'pagadas')
            setSelectedDate(''); setRange(undefined); setPage(1); setSelected(null); setSuccess('')
          }}>
            <option value="all">Todas</option>
            <option value="pendientes">Pendientes</option>
            <option value="pagadas">Pagadas</option>
          </select></label>
          <label>Usuario<select value={userId} disabled={saving || usersLoading} onChange={e => { setUserId(e.target.value); setPage(1); setSelected(null); setSuccess('') }}>
            <option value="">Todos</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label>Fecha<input type="date" value={selectedDate} min={dateLimits.desde} max={dateLimits.hasta} disabled={saving} onChange={e => {
            const day = e.target.value
            if (day && (day < dateLimits.desde || day > dateLimits.hasta)) return
            setSelectedDate(day); setRange(day ? { desde: day, hasta: day } : undefined); setPage(1); setSelected(null); setSuccess('')
          }} /></label>
          <RefreshButton label="Actualizar ventas" loading={loading || saving} onClick={() => { setPage(1); setRevision(v => v + 1) }} />
        </div>
        {usersLoading && <p role="status">Cargando usuarios…</p>}
        {usersError && <p role="alert">{usersError}</p>}
      </div>}
      <div className="sales-heading">
      {isAdmin && <div className="sale-list-filters sale-date-filters sale-arranged-filters">
<div className="sale-filter-stack"><div className="sale-user-cash-row"><label>Usuario<select value={userId} disabled={saving || usersLoading} onChange={event => {
          setUserId(event.target.value); setPage(1); setSelected(null); setSuccess('')
        }}><option value="">Todos</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label><Button variant="secondary" disabled={saving || loading} onClick={() => {
          setSelectedDate(''); setRange(undefined); setUserId(''); setPage(1); setSelected(null); setSuccess('')
        }}>Caja activa</Button></div>
<div className="sale-date-row"><label className="sale-filter-date">Fecha<input type="date" value={selectedDate} min={dateLimits.desde} max={dateLimits.hasta} disabled={saving} onChange={event => {
          const day = event.target.value
          if (day && (day < dateLimits.desde || day > dateLimits.hasta)) return
          setSelectedDate(day); setUserId('')
          setRange(day ? { desde: day, hasta: day } : undefined)
          setPage(1); setSelected(null); setSuccess('')
        }} /></label><RefreshButton label="Actualizar ventas" loading={loading || saving} onClick={() => { setPage(1); setRevision(v => v + 1) }} /></div></div>
<div className="sale-totals-stack"><div className="sale-profit-summary"><span>Total de ventas</span><div className="sale-profit-card"><div>
<strong aria-label={salesVisible ? undefined : 'Total de ventas oculto'}>{salesVisible ? (salesTotal === null ? '—' : money.format(salesTotal)) : 'Q ••••••'}</strong>
<button type="button" className="sale-profit-toggle" aria-label={salesVisible ? 'Ocultar total de ventas' : 'Mostrar total de ventas'} title={salesVisible ? 'Ocultar' : 'Mostrar'} aria-pressed={salesVisible} onClick={() => setSalesVisible(v => !v)}>
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!salesVisible && <path d="m3 3 18 18" />}</svg></button>
</div></div></div><div className="sale-profit-summary"><span>Ganancia total</span><div className="sale-profit-card"><div>
<strong aria-label={profitVisible ? undefined : 'Ganancia oculta'}>{profitVisible ? (profitTotal === null ? '—' : money.format(profitTotal)) : 'Q ••••••'}</strong>
<button type="button" className="sale-profit-toggle" aria-label={profitVisible ? 'Ocultar ganancia total' : 'Mostrar ganancia total'} title={profitVisible ? 'Ocultar' : 'Mostrar'} aria-pressed={profitVisible} onClick={() => setProfitVisible(v => !v)}>
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!profitVisible && <path d="m3 3 18 18" />}</svg></button>
</div></div></div></div>
{usersLoading && <span role="status">Cargando usuarios…</span>}
        {usersError && <div role="alert"><p>{usersError}</p><Button variant="secondary" disabled={saving} onClick={() => setRevision(v => v + 1)}>Reintentar usuarios</Button></div>}
      </div>}
        {!isAdmin && <RefreshButton label="Actualizar ventas" loading={loading || saving} onClick={() => { setPage(1); setRevision(v => v + 1) }} />}
      </div>

      {toolbarTarget ? createPortal(mobileToolbar, toolbarTarget) : mobileToolbar}
      {isAdmin && mobileFiltersOpen && !desktopView && createPortal(<dialog ref={mobileFiltersDialog} className="sales-page sale-list-view sale-mobile-filter-dialog" aria-label="Filtros de ventas" onCancel={event => { event.preventDefault(); setMobileFiltersOpen(false) }}><div className="sale-mobile-filters" onKeyDown={event => {
        if (event.key === 'Escape') { setMobileFiltersOpen(false); document.querySelector<HTMLButtonElement>('.sale-mobile-user-filter')?.focus() }
      }}>
        <div className="sale-mobile-filters-heading"><strong>Filtros</strong>
          <button className="icon-btn" type="button" aria-label="Cerrar filtros" title="Cerrar filtros" onClick={() => { setMobileFiltersOpen(false); document.querySelector<HTMLButtonElement>('.sale-mobile-user-filter')?.focus() }}>×</button>
        </div>
        <label>Usuario<select value={userId} disabled={saving || usersLoading} onChange={event => { setUserId(event.target.value); setPage(1); setSelected(null); setSuccess('') }}>
          <option value="">Todos</option>{users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
        </select></label>
        <label>Fecha<input type="date" value={selectedDate} min={dateLimits.desde} max={dateLimits.hasta} disabled={saving} onChange={event => {
          const day = event.target.value
          if (day && (day < dateLimits.desde || day > dateLimits.hasta)) return
          setSelectedDate(day); setRange(day ? { desde: day, hasta: day } : undefined); setPage(1); setSelected(null)
        }} /></label>
        <Button variant="secondary" disabled={saving || loading} onClick={() => { setSelectedDate(''); setRange(undefined); setUserId(''); setPage(1); setSelected(null) }}>Caja activa</Button>
      </div></dialog>, document.body)}
      {isAdmin && <div className="sale-mobile-summary-card">
        <div><span>Total de ventas</span><strong>{salesVisible ? (salesTotal === null ? '—' : money.format(salesTotal)) : 'Q ••••••'}</strong></div>
        <div><span>Ganancia</span><strong>{profitVisible ? (profitTotal === null ? '—' : money.format(profitTotal)) : 'Q ••••••'}</strong></div>
        <button type="button" className="sale-mobile-icon" aria-label={salesVisible && profitVisible && receivableVisible ? 'Ocultar importes' : 'Mostrar importes'} aria-pressed={salesVisible && profitVisible && receivableVisible} onClick={() => { const visible = !(salesVisible && profitVisible && receivableVisible); setSalesVisible(visible); setProfitVisible(visible); setReceivableVisible(visible) }}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!(salesVisible && profitVisible && receivableVisible) && <path d="m3 3 18 18" />}</svg>
        </button>
        {/* Por cobrar abajo, con la cantidad de ventas con saldo. */}
        <p className="sale-mobile-receivable"><span>Por cobrar</span>
          <strong>{receivableVisible ? (receivable === null ? '—' : money.format(receivable)) : 'Q ••••••'}</strong>
          {pendingCount !== null && <small>· {pendingCount} {pendingCount === 1 ? 'venta' : 'ventas'}</small>}
        </p>
      </div>}
      {/* Filtros debajo del resumen: primero los totales, luego qué ventas ver. */}
      <div className="sale-mobile-tabs">
        <div className="sale-mobile-tab-row filter-chips" role="group" aria-label="Estado de las ventas de esta página">
          <button type="button" aria-pressed={mobileStatus === 'all'} onClick={() => setMobileStatus('all')}>Todas ({rows.length})</button>
          <button type="button" aria-pressed={mobileStatus === 'pending'} onClick={() => setMobileStatus('pending')}>Pendientes ({rows.filter(sale => sale.saldo_pendiente > 0).length})</button>
          <button type="button" aria-pressed={mobileStatus === 'paid'} onClick={() => setMobileStatus('paid')}>Pagadas ({rows.filter(sale => sale.saldo_pendiente === 0).length})</button>
        </div>
      </div>
      {error && <div role="alert" className="sale-list-error"><p>{error}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button></div>}
      {felStatusesError && <p className="sale-fel-status-error" role="status">No se pudo consultar la certificación. <Button variant="secondary" size="sm" onClick={() => setFelRevision(value => value + 1)}>Reintentar estados FEL</Button></p>}
      <div className="sale-list-body" aria-busy={loading}>
        {loading ? <p role="status">Cargando ventas…</p> : !error && rows.length === 0 ?
          <p role="status" className="sale-list-empty">{emptyIcon}<span>{isAdmin && range ? 'No hay ventas para los filtros de esa fecha.' : 'No hay ventas para mostrar. La caja puede estar cerrada o aún no tener ventas.'}</span></p> : !error && <>
            {!mobileRows.length && <p className="sale-mobile-empty sale-list-empty" role="status">{emptyIcon}<span>No hay ventas que coincidan en esta página.</span></p>}
            <ul className="sale-mobile-cards" aria-label="Ventas">
              {mobileRows.map(sale => <li key={sale.id_ventas} className={`sale-mobile-sale${sale.saldo_pendiente > 0 ? ' is-pending' : ''}${selected?.id_ventas === sale.id_ventas ? ' is-selected' : ''}`}>
                <button type="button" className="sale-mobile-card"
                  disabled={saving} aria-label={`Ver detalle de la venta de ${sale.cliente}`}
                  aria-expanded={selected?.id_ventas === sale.id_ventas}
                  onClick={() => { setSelected(sale); setSuccess('') }}>
                  {/* Círculo con iniciales · cliente con hora y vendedor · total con Pagada o Saldo. */}
                  <span className="sale-mobile-card-avatar" aria-hidden="true">{initials(sale.cliente)}</span>
                  <span className="sale-mobile-card-info">
                    <strong className="sale-mobile-card-client" title={sale.cliente}>{sale.cliente}</strong>
                    <span className="sale-mobile-card-meta">{Number.isNaN(Date.parse(sale.fecha_venta)) ? 'Hora no disponible' : saleTime(sale.fecha_venta)} · {titleCase(sale.usuario)}</span>
                  </span>
                  <span className="sale-mobile-card-amounts">
                    <strong className="sale-mobile-card-total">{money.format(sale.total)}</strong>
                    {sale.saldo_pendiente === 0
                      ? <span className="sale-mobile-card-paid">Pagada</span>
                      : <span className="sale-mobile-card-balance">Saldo {money.format(sale.saldo_pendiente)}</span>}
                    {FEL_HABILITADO && <SaleFelBadge status={felStatuses[sale.id_ventas]} loading={felStatusesLoading} />}
                  </span>
                </button>
              </li>)}
            </ul>
            <div className="sales-table-scroll" role="region" aria-label="Listado de ventas" tabIndex={0}>
              <table className="sale-history-table"><caption className="sr-only">{isAdmin && range ? 'Ventas de la fecha seleccionada, de todas las sesiones de caja' : 'Ventas registradas en la sesión de caja abierta'}</caption>
                <colgroup>
                  <col className="sale-history-time-col" /><col className="sale-history-client-col" /><col className="sale-history-seller-col" />
                  <col className="sale-history-amount-col" /><col className="sale-history-amount-col" />
                  <col className="sale-history-status-col" /><col className="sale-history-actions-col" />
                </colgroup>
                <thead><tr><th scope="col">Hora</th><th scope="col">Cliente</th><th scope="col">Responsable</th><th scope="col" className="sale-list-money">Total</th><th scope="col" className="sale-list-money">Saldo</th><th scope="col">Estado</th><th scope="col"><span className="sr-only">Opciones</span></th></tr></thead>
                <tbody>{rows.map(sale => <tr key={sale.id_ventas} className={selected?.id_ventas === sale.id_ventas ? 'sale-list-row is-selected' : 'sale-list-row'}
                  tabIndex={saving ? -1 : 0} aria-label={'Ver detalle de la venta de ' + sale.cliente} aria-expanded={selected?.id_ventas === sale.id_ventas}
                  onKeyDown={event => { if (!saving && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setSelected(sale); setSuccess('') } }}
                  onClick={() => { if (!saving) { setSelected(sale); setSuccess('') } }}>
                  <td className="sale-history-time">{saleTime(sale.fecha_venta)}</td>
                  <td className="sale-history-name sale-history-client-cell" title={sale.cliente}><span className="sale-history-client-text">{sale.cliente}</span>{FEL_HABILITADO && <SaleFelMark status={felStatuses[sale.id_ventas]} loading={felStatusesLoading} />}</td><td className="sale-history-name sale-history-seller" title={sale.usuario}>{titleCase(sale.usuario)}</td><td className="sale-list-money sale-history-total">{money.format(sale.total)}</td>

                  <td className="sale-list-money">{sale.saldo_pendiente > 0 ? <span className="sale-history-due">{money.format(sale.saldo_pendiente)}</span> : <span className="sale-history-zero" aria-label="Sin saldo">—</span>}</td>
                  <td><span className={sale.saldo_pendiente === 0 ? 'sale-list-status is-paid' : 'sale-list-status'}>{sale.saldo_pendiente === 0 ? 'Pagada' : sale.estado}</span></td>
                  <td className="sale-history-actions"><SaleReceiptActions saleId={sale.id_ventas} disabled={saving} onPrint={setPrintSaleId} onShare={setShareSaleId} /></td>
                </tr>)}</tbody>
              </table>
            </div>
          </>}
      </div>
      <footer className="sale-list-footer">
        <label className="sale-list-page-size">Filas por página
          <select value={pageSize} disabled={loading || saving} onChange={event => { setPageSize(Number(event.target.value)); setPage(1) }}>
            <option value={10}>10</option><option value={25}>25</option><option value={50}>50</option>
          </select>
        </label>
        {!error && (page > 1 || hasNext) && <nav className="sales-history-pagination" aria-label="Páginas de ventas">
          <button className="icon-btn icon-btn-outline" type="button" disabled={loading || saving || page === 1} onClick={() => setPage(v => v - 1)} aria-label="Página anterior" title="Página anterior"><span aria-hidden="true" className="sale-page-arrow-desktop">←</span><span aria-hidden="true" className="sale-page-arrow-mobile">‹</span></button>
          <span>Página {page}</span>
          <button className="icon-btn icon-btn-outline" type="button" disabled={loading || saving || !hasNext} onClick={() => setPage(v => v + 1)} aria-label="Página siguiente" title="Página siguiente"><span aria-hidden="true" className="sale-page-arrow-desktop">→</span><span aria-hidden="true" className="sale-page-arrow-mobile">›</span></button>
        </nav>}
      </footer>
    </div>
  </section>
}
