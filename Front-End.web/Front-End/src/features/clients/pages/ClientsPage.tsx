import { EditClientDialog } from './EditClientDialog'
import { lastSevenSaleDays } from '../../sales/utils/saleDateRange'
import { ClientSaleDetails } from './ClientSaleDetails'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { loadClients, loadClientSummary, loadClientSales } from '../api/clientsApi'
import type { Client, ClientPage, ClientSummary, ClientSalesPage, ClientSale } from '../api/clientsApi'
import '../../sales/pages/SalesPage.css'
import './ClientsPage.css'
import { titleCase } from '../../../shared/text/titleCase'
import { loadAccounts } from '../../accounts/api/accountsApi'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
const date = new Intl.DateTimeFormat('es-GT', { dateStyle: 'short' })
function Pages({ page, more, loading, onChange }: { page: number; more: boolean; loading: boolean; onChange: (page: number) => void }) {
  return page > 1 || more ? <nav className="clients-pagination" aria-label="Páginas">
    <button className="icon-btn icon-btn-outline" type="button" aria-label="Página anterior" disabled={loading || page === 1} onClick={() => onChange(page - 1)}>←</button>
    <span>Página {page}</span><button className="icon-btn icon-btn-outline" type="button" aria-label="Página siguiente" disabled={loading || !more} onClick={() => onChange(page + 1)}>→</button>
  </nav> : null
}
const moneyFormat = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
// Iniciales para el círculo de la tarjeta (teléfono): primera letra de las dos primeras palabras.
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase() || '?'

export function ClientsPage({ onOpenAccounts }: { onOpenAccounts?: () => void } = {}) {
  const { session, logout } = useAuth()
  const token = session?.token
  const allowed = session?.user.role === 'ADMINISTRADOR'
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState({ search: '', page: 1 })
  const [data, setData] = useState<ClientPage<Client> | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  // Resumen del encabezado: total de clientes (sin búsqueda) y lo pendiente de cobro (de Cuentas por cobrar).
  const [allClients, setAllClients] = useState<number | null>(null)
  const [receivable, setReceivable] = useState<{ total: number; sales: number } | null>(null)
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) logout('La sesión ya no es válida.')
    return e instanceof Error ? e.message : 'No se pudo consultar la información de clientes.'
  }, [logout])
  useEffect(() => {
    const timer = window.setTimeout(() => setFilter(f => f.search === search.trim() ? f : { search: search.trim(), page: 1 }), 300)
    return () => window.clearTimeout(timer)
  }, [search])
  useEffect(() => {
    if (!token || !allowed || selected !== null) return
    const abort = new AbortController()
    setLoading(true); setError(''); setData(null)
    void loadClients(token, filter.page, filter.search, abort.signal).then(result => {
      if (abort.signal.aborted) return
      setData(result)
      if (!filter.search) setAllClients(result.totalRegistros)
    })
      .catch(e => { if (!abort.signal.aborted) setError(fail(e)) })
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [token, allowed, filter, revision, selected, fail])
  useEffect(() => {
    if (!token || !allowed) return
    const abort = new AbortController()
    // Si falla, el resumen solo se oculta: no impide consultar los clientes.
    void loadAccounts(token, 'cobrar', 1, '', abort.signal)
      .then(result => { if (!abort.signal.aborted) setReceivable({ total: result.totalPorCobrar, sales: result.totalRegistros }) })
      .catch(() => { if (!abort.signal.aborted) setReceivable(null) })
    return () => abort.abort()
  }, [token, allowed, revision])
  if (!allowed || !token) return null
  if (selected !== null) return <ClientDetails key={selected} id={selected} token={token} fail={fail} onBack={() => setSelected(null)} />
  return <section className="clients-panel clients-list-panel" aria-label="Clientes">
    <header className="clients-header">
      <div className="clients-heading">
        <h1>Clientes</h1>
        <p>Consulta a tus clientes, su historial de compras y lo que tienen pendiente.</p>
      </div>
      <div className="clients-toolbar">
        <label className="clients-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" aria-label="Buscar clientes por nombre, NIT o teléfono" placeholder="Buscar por nombre, NIT o teléfono" maxLength={100} value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <RefreshButton label="Actualizar clientes" loading={loading} onClick={() => setRevision(v => v + 1)} />
      </div>
    </header>
    <div className="clients-summary clients-summary-list" aria-label="Resumen de clientes">
      <article><span>Clientes</span>
        <strong>{filter.search && data ? data.totalRegistros.toLocaleString('es-GT') : allClients === null ? '—' : allClients.toLocaleString('es-GT')}</strong>
        {filter.search && data && allClients !== null && <small>de {allClients.toLocaleString('es-GT')}</small>}</article>
      {receivable && <>
        <article><span>Ventas con saldo</span><strong>{receivable.sales.toLocaleString('es-GT')}</strong><small>pendientes de pago</small></article>
        <article className="is-due"><span>Total por cobrar</span><strong>{moneyFormat.format(receivable.total)}</strong>
          {onOpenAccounts ? <button type="button" className="clients-summary-link" onClick={onOpenAccounts}>Ver en Cuentas <span aria-hidden="true">→</span></button> : <small>en Cuentas por cobrar</small>}</article>
      </>}
    </div>
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Cargando clientes…</p> : data && <>
      {data.items.length === 0 ? <p>No hay clientes que coincidan con la búsqueda.</p> : <div className="clients-table-scroll"><table>
        <thead><tr><th>Cliente</th><th>NIT</th><th>Teléfono</th><th>Dirección</th></tr></thead>
        <tbody>{data.items.map(c => <tr key={c.idCliente} className="clients-row" onClick={() => setSelected(c.idCliente)}><td data-label="Cliente" className="clients-card-main">
          <span className="clients-avatar" aria-hidden="true">{initials(c.nombre)}</span>
          <span className="clients-card-text"><button type="button" className="clients-name" onClick={event => { event.stopPropagation(); setSelected(c.idCliente) }}>{c.nombre}</button>
            {/* Teléfono: contacto en una sola línea, sin etiquetas. */}
            <span className="clients-card-meta">{[c.telefono, c.direccion].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</span></span>
          <span className="clients-card-chevron" aria-hidden="true">›</span></td>
          <td className="clients-list-nit clients-muted" data-label="NIT">{c.nit || '—'}</td><td data-label="Teléfono" className="clients-muted">{c.telefono || '—'}</td><td data-label="Dirección" className="clients-secondary">{c.direccion || '—'}</td>
</tr>)}</tbody>
      </table></div>}
      <Pages page={filter.page} more={data.hayMas} loading={loading} onChange={page => setFilter(f => ({ ...f, page }))} />
    </>}
  </section>
}
function ClientDetails({ id, token, fail, onBack }: { id: number; token: string; fail: (e: unknown) => string; onBack: () => void }) {
  const [editing, setEditing] = useState(false)
  const [selectedSale, setSelectedSale] = useState<ClientSale | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [summary, setSummary] = useState<ClientSummary | null>(null)
  const [sales, setSales] = useState<ClientSalesPage | null>(null)
  const [page, setPage] = useState(1)
  const [selectedDate, setSelectedDate] = useState('')
  const today = lastSevenSaleDays().hasta
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => { heading.current?.focus() }, [])
  // Teléfono: ficha propia (flecha a la izquierda, tarjeta con iniciales, saldo destacado, historial compacto). La PC no cambia.
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 801px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 801px)')
    const update = () => setDesktop(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const [moreData, setMoreData] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const timer = window.setTimeout(() => setCopied(false), 2000); return () => window.clearTimeout(timer) }, [copied])
  const copyPhone = (phone: string) => { void navigator.clipboard?.writeText(phone).then(() => setCopied(true)).catch(() => undefined) }
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true); setError(''); setSales(null)
    void Promise.all([loadClientSummary(token, id, abort.signal), loadClientSales(token, id, page, abort.signal, selectedDate)])
      .then(([s, h]) => { if (!abort.signal.aborted) { setSummary(s); setSales(h) } })
      .catch(e => { if (!abort.signal.aborted) { setSummary(null); setError(fail(e)) } })
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [id, token, page, selectedDate, fail])
  const c = summary?.cliente
  const fullName = c ? [c.nombre, c.apellido].filter(Boolean).join(' ') : ''
  const openSale = (s: ClientSale) => setSelectedSale(s)
  return <section className={desktop ? 'clients-panel' : 'clients-panel clients-detail-mobile'} aria-label="Detalle del cliente">
    {!desktop ? <div className="clients-mobile-detail-bar">
      <button type="button" className="clients-mobile-back" onClick={onBack} aria-label="Regresar a clientes" title="Regresar a clientes"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7M5 12h14" /></svg></button>
      <h2 ref={heading} tabIndex={-1}>{c ? fullName : 'Detalle del cliente'}</h2>
      {summary && !loading && <button type="button" className="clients-mobile-edit" onClick={() => setEditing(true)} aria-haspopup="dialog">Editar</button>}
    </div> : <div className="clients-toolbar clients-detail-heading">
    <h2 ref={heading} tabIndex={-1}>{c ? [c.nombre, c.apellido].filter(Boolean).join(' ') : 'Detalle del cliente'}</h2>{summary && !loading && <button type="button" className="clients-edit-trigger" onClick={() => setEditing(true)} aria-haspopup="dialog">Editar</button>}<button type="button" className="clients-back-icon" onClick={onBack} aria-label="Regresar a clientes" title="Regresar a clientes"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7M5 12h14" /></svg></button></div>}
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">Cargando historial…</p>}
    {summary && c && !desktop && <>
      <article className="clients-mobile-card">
        <div className="clients-mobile-card-main">
          <span className="clients-avatar" aria-hidden="true">{initials(fullName)}</span>
          <div className="clients-mobile-card-text">
            {c.telefono ? <span className="clients-mobile-phone"><span><span className="clients-mobile-phone-label">Teléfono:</span> {c.telefono}</span>
              <button type="button" className="clients-mobile-copy" onClick={() => copyPhone(c.telefono ?? '')} aria-label={copied ? 'Número copiado' : 'Copiar número de teléfono'} title="Copiar número">
                {copied ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
                  : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>}
                <span>{copied ? 'Copiado' : 'Copiar'}</span></button></span>
              : <span className="clients-mobile-muted">Sin teléfono</span>}
            <span className="clients-mobile-muted">NIT: {c.nit || 'CF'}{summary.estado ? '' : ' · Inactivo'}</span>
          </div>
        </div>
        <button type="button" className="clients-mobile-more" aria-expanded={moreData} onClick={() => setMoreData(v => !v)}>{moreData ? 'Ocultar datos' : 'Ver más datos'}<span aria-hidden="true">{moreData ? '▴' : '▾'}</span></button>
        {moreData && <dl className="clients-mobile-more-data">{[['DPI', c.dpi], ['Correo', c.correo_electronico], ['Dirección', c.direccion], ['Estado', summary.estado ? 'Activo' : 'Inactivo']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>}
      </article>
      <div className="clients-mobile-balance" aria-label="Resumen del cliente">
        <span>Saldo pendiente</span>
        {summary.saldoPendiente > 0 ? <strong>{money.format(summary.saldoPendiente)}</strong> : <strong className="is-clear"><span aria-hidden="true">✓ </span>Sin saldo</strong>}
        <small>Comprado {money.format(summary.totalComprado)} · Pagado {money.format(summary.totalPagado)} · {summary.cantidadVentas} {summary.cantidadVentas === 1 ? 'venta' : 'ventas'}</small>
      </div>
    </>}
    {summary && c && desktop && <>
      <dl className="clients-personal">{[['NIT', c.nit], ['DPI', c.dpi], ['Teléfono', c.telefono], ['Correo', c.correo_electronico], ['Dirección', c.direccion], ['Estado', summary.estado ? 'Activo' : 'Inactivo']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
      <div className="clients-summary clients-summary-detail"><article><span>Total comprado</span><strong>{money.format(summary.totalComprado)}</strong><small>{summary.cantidadVentas} ventas</small></article>
        <article className="is-paid"><span>Total pagado</span><strong>{money.format(summary.totalPagado)}</strong></article>
        <article className="is-due"><span>Saldo pendiente</span><strong>{money.format(summary.saldoPendiente)}</strong></article></div>
    </>}
    <div className="clients-history-toolbar"><div className="clients-history-title"><h3><span className="clients-history-desktop-title">Historial de ventas</span><span className="clients-history-mobile-title">Historial</span></h3>{!selectedDate && <span className="clients-history-period">últimos 30 días</span>}</div><label className="clients-history-date" title={selectedDate || 'Filtrar por fecha'}><span className="clients-history-date-label">Fecha</span><svg className="clients-history-calendar-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></svg><input type="date" aria-label="Filtrar ventas del cliente por fecha" onClick={e => { if (window.matchMedia('(max-width: 800px)').matches) { try { e.currentTarget.showPicker?.() } catch { /* El control nativo sigue disponible. */ } } }} value={selectedDate} max={today} onChange={e => { const value = e.target.value; if (value && value > today) return; setSelectedDate(value); setPage(1); setSelectedSale(null) }} /></label></div>

    {!loading && sales && <>{sales.items.length === 0 ? <p>No hay ventas para la fecha o período seleccionado.</p> : !desktop ? <ul className="clients-mobile-sales" aria-label="Ventas del cliente">
      {sales.items.map(s => <li key={s.idVenta}><button type="button" className="clients-mobile-sale" aria-haspopup="dialog" aria-label={`Ver detalles de venta ${s.idVenta}`} onClick={() => openSale(s)}>
        <span className="clients-mobile-sale-text"><strong>Venta #{s.idVenta}</strong><span>{date.format(new Date(s.fecha))} · {titleCase(s.nombreResponsable ?? s.responsable)}</span></span>
        <span className="clients-mobile-sale-amount"><strong>{money.format(s.total)}</strong>{s.saldo > 0 ? <span className="clients-mobile-sale-due">Saldo {money.format(s.saldo)}</span> : <span className="clients-mobile-sale-paid">Pagada</span>}</span>
      </button></li>)}
    </ul> : <div className="clients-table-scroll"><table className="clients-sales-table">
      <thead><tr><th>Venta</th><th>Fecha</th><th>Responsable</th><th>Total</th><th>Pagado</th><th>Saldo</th><th>Estado</th></tr></thead>
      <tbody>{sales.items.map(s => <tr key={s.idVenta} className="clients-sale-row" tabIndex={0} aria-haspopup="dialog" aria-label={`Ver detalles de venta ${s.idVenta}`} onClick={event => { event.currentTarget.focus(); setSelectedSale(s) }} onKeyDown={event => { if (event.target === event.currentTarget && !event.nativeEvent.isComposing && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setSelectedSale(s) } }}><td data-label="Venta">#{s.idVenta}</td><td data-label="Fecha">{date.format(new Date(s.fecha))}</td><td data-label="Responsable" className="clients-secondary"><span className="clients-responsible-full">{titleCase(s.responsable)}</span><span className="clients-responsible-name">{titleCase(s.nombreResponsable ?? s.responsable)}</span></td>
        <td data-label="Total">{money.format(s.total)}</td><td data-label="Pagado">{money.format(s.pagado)}</td><td data-label="Saldo" className={s.saldo > 0 ? 'clients-due' : 'clients-zero'}>{s.saldo > 0 ? money.format(s.saldo) : <span aria-label="Sin saldo">—</span>}</td><td data-label="Estado"><span className={s.saldo > 0 ? 'clients-status' : 'clients-status is-paid'}>{s.estado}</span></td>
        </tr>)}</tbody>
    </table></div>}<Pages page={page} more={sales.hayMas} loading={loading} onChange={setPage} /></>}
    {editing && summary && <EditClientDialog summary={summary} token={token} fail={fail} onClose={() => setEditing(false)} onSaved={updated => { setSummary(updated); setEditing(false) }} />}
    {selectedSale && <ClientSaleDetails key={selectedSale.idVenta} sale={selectedSale} clientName={c ? [c.nombre, c.apellido].filter(Boolean).join(' ') : ''} token={token} fail={fail} onClose={() => setSelectedSale(null)} />}
  </section>
}

