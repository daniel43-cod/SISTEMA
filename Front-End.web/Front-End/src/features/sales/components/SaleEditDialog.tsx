import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { loadSaleProducts } from '../api/salesApi'
import { loadSaleCustomers } from '../api/customersApi'
import type { SaleCustomer } from '../api/customersApi'
import { loadSaleEdit, editingProducts, editingRows, editSaleBody, updateSale } from '../api/saleEditApi'
import type { SaleEdit } from '../api/saleEditApi'
import { saleOptions, filterSaleOptions } from '../utils/saleSearch'
import type { SaleDraft, SaleOption } from '../utils/saleSearch'
import { saleTotals } from '../utils/saleValidation'
import { saleEditIssues } from '../utils/saleEditValidation'
import type { SaleProduct } from '../utils/saleValidation'
import { SaleSurtidoEditor } from './SaleSurtidoEditor'
import './SaleEditDialog.css'
import { Button } from '../../../shared/ui/Button'
import { refreshCostNotifications } from '../../cost-notifications/api/costNotificationsApi'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function SaleEditDialog({ saleId, onClose, onSaved, onBusy }: { saleId: number; onClose: () => void; onSaved: () => void; onBusy: (v: boolean) => void }) {
  const { session, logout } = useAuth()
  const token = session?.token ?? ''
  const panel = useRef<HTMLDialogElement>(null)
  const busy = useRef(false)
  const alive = useRef(true)
  const nextKey = useRef(0)
  const [original, setOriginal] = useState<SaleEdit | null>(null)
  const [products, setProducts] = useState<SaleProduct[]>([])
  const [customers, setCustomers] = useState<SaleCustomer[]>([])
  const [client, setClient] = useState(0)
  const [clientSearch, setClientSearch] = useState('')
  const [choosingClient, setChoosingClient] = useState(false)
  const [rows, setRows] = useState<SaleDraft[]>([])
  const [search, setSearch] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [blocked, setBlocked] = useState('')
  const [revision, setRevision] = useState(0)
  const [surtido, setSurtido] = useState<{ option: SaleOption; key?: number } | null>(null)
  const options = useMemo(() => saleOptions(products), [products])
  const fieldIssues = attempted ? saleEditIssues(client, rows) : []
  const fieldError = (field: string) => fieldIssues.find(issue => issue.field === field)?.message
  const matches = filterSaleOptions(options, search, rows.flatMap(r => r.selection ? [r.selection.presentation.id_producto_presentacion] : [])).slice(0, 30)
  let total: number | null = null
  try { total = saleTotals(rows.flatMap(r => r.selection ? [r.selection] : [])) / 100 } catch { /* Se validan las líneas antes de guardar. */ }
  useEffect(() => {
    alive.current = true
    const previous = document.activeElement
    const dialog = panel.current
    dialog?.showModal()
    return () => { alive.current = false; dialog?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [])
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true); setError('')
    void (async () => {
      try {
        const data = await loadSaleEdit(saleId, token, abort.signal)
        if (abort.signal.aborted) return
        setOriginal(data); setBlocked(data.motivoBloqueo ?? '')
        if (!data.puedeEditar) return
        const [catalog, clients] = await Promise.all([loadSaleProducts(token, abort.signal), loadSaleCustomers(token, abort.signal)])
        if (abort.signal.aborted) return
        const adjusted = editingProducts(catalog, data.detalles)
        const initial = editingRows(adjusted, data.detalles)
        setProducts(adjusted); setRows(initial); nextKey.current = initial.length
        setCustomers(clients); setClient(data.idCliente); setClientSearch(clients.find(c => c.id_cliente === data.idCliente)?.nombre ?? '')
        setNote(data.observacion ?? '')
      } catch (e) {
        if (abort.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) logout('La sesión ya no es válida.')
        else setError(e instanceof Error ? e.message : 'No se pudo cargar la venta.')
      } finally { if (!abort.signal.aborted) setLoading(false) }
    })()
    return () => abort.abort()
  }, [saleId, token, logout, revision])
  function add(option: SaleOption) {
    if (option.product.id_surtido) { setSurtido({ option }); return }
    setRows(r => [...r, { key: nextKey.current++, text: option.label, selection: { product: option.product, presentation: option.presentation, quantity: '', discount: '' } }]); setSearch('')
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy.current || blocked || !original || loading) return
    const issues = saleEditIssues(client, rows)
    setAttempted(true)
    if (issues.length) {
      setError('')
      requestAnimationFrame(() => {
        const field = panel.current?.querySelector<HTMLElement>(`[data-edit-field="${issues[0].field}"]`)
        field?.focus({ preventScroll: true }); field?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
      return
    }
    try {
      const body = editSaleBody(original, client, note, rows)
      busy.current = true; setSaving(true); onBusy(true); setError('')
      await updateSale(saleId, body, token)
      // La edición pudo dejar productos en el mínimo o en 0: la campana vuelve a consultar.
      refreshCostNotifications()
      if (alive.current) onSaved()
    } catch (e) {
      if (!alive.current) return
      if (e instanceof ApiError && e.status === 401) logout('La sesión ya no es válida.')
      else {
        setError(e instanceof Error ? e.message : 'No se pudo guardar la venta.')
        if (e instanceof ApiError && e.status === 409) {
          try { const latest = await loadSaleEdit(saleId, token); if (alive.current && !latest.puedeEditar) setBlocked(latest.motivoBloqueo ?? 'Esta venta ya no puede editarse.') } catch { /* Conserva el formulario y su mensaje. */ }
        }
      }
    } finally { busy.current = false; onBusy(false); if (alive.current) setSaving(false) }
  }
  return createPortal(<><dialog ref={panel} className="sale-edit-dialog" aria-labelledby="sale-edit-title" onCancel={e => { e.preventDefault(); if (!busy.current) onClose() }}>
    <form onSubmit={submit}><header><h2 id="sale-edit-title">Editar venta #{saleId}</h2><div><Button variant="primary" type="submit" disabled={saving || loading || !!blocked || !original || !products.length}>Guardar</Button><button className="icon-btn" type="button" aria-label="Cerrar edición de venta" disabled={saving} onClick={onClose}>×</button></div></header>
      {loading && <p role="status">Cargando venta…</p>}{blocked && <p role="alert">{blocked}</p>}{error && <p role="alert">{error}</p>}
      {!loading && !products.length && !blocked && <Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button>}
      {!loading && !blocked && products.length > 0 && <fieldset disabled={saving}>
        <label>Cliente<input data-edit-field="client" aria-invalid={!!fieldError('client')} aria-describedby={fieldError('client') ? 'sale-edit-client-error' : undefined} value={clientSearch} maxLength={100} onChange={e => { setClientSearch(e.target.value); setClient(0); setChoosingClient(true) }} />{fieldError('client') && <span className="sale-edit-field-error" id="sale-edit-client-error" role="alert">{fieldError('client')}</span>}</label>
        {choosingClient && <ul className="sale-edit-matches">{customers.filter(c => c.nombre.toLowerCase().includes(clientSearch.toLowerCase())).slice(0, 30).map(c => <li key={c.id_cliente}><button type="button" onClick={() => { setClient(c.id_cliente); setClientSearch(c.nombre); setChoosingClient(false) }}>{c.nombre}</button></li>)}</ul>}
        <label>Agregar otro producto<input data-edit-field="products" aria-invalid={!!fieldError('products')} aria-describedby={fieldError('products') ? 'sale-edit-products-error' : undefined} placeholder="Buscar producto o presentación" value={search} maxLength={200} onChange={e => setSearch(e.target.value)} />{fieldError('products') && <span className="sale-edit-field-error" id="sale-edit-products-error" role="alert">{fieldError('products')}</span>}</label>
        {search.trim() && <ul className="sale-edit-matches">{matches.map(o => <li key={o.presentation.id_producto_presentacion}><button type="button" className="sale-edit-add-match" onClick={() => add(o)}><span>{o.label}</span><strong>+ Agregar</strong></button></li>)}{!matches.length && <li>No hay coincidencias disponibles.</li>}</ul>}
        <p>Los importes se recalculan con los precios vigentes.</p>
        <h3>Productos de la venta ({rows.length})</h3><ul className="sale-edit-lines">{rows.map(row => <li key={row.key}><strong>{row.text}</strong><button type="button" aria-label={`Quitar ${row.text}`} title="Quitar producto de la venta" onClick={() => setRows(r => r.filter(x => x.key !== row.key))}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></svg></button>
          <label>Cantidad<input data-edit-field={`quantity-${row.key}`} aria-invalid={!!fieldError(`quantity-${row.key}`)} aria-describedby={fieldError(`quantity-${row.key}`) ? `sale-edit-quantity-error-${row.key}` : undefined} inputMode="numeric" value={row.selection?.quantity ?? ''} maxLength={10} onChange={e => { if (/^[0-9]*$/.test(e.target.value)) setRows(r => r.map(x => x.key === row.key && x.selection ? { ...x, selection: { ...x.selection, quantity: e.target.value } } : x)) }} />{fieldError(`quantity-${row.key}`) && <span className="sale-edit-field-error" id={`sale-edit-quantity-error-${row.key}`} role="alert">{fieldError(`quantity-${row.key}`)}</span>}</label>
          <label>Descuento<input data-edit-field={`discount-${row.key}`} aria-invalid={!!fieldError(`discount-${row.key}`)} aria-describedby={fieldError(`discount-${row.key}`) ? `sale-edit-discount-error-${row.key}` : undefined} inputMode="decimal" value={row.selection?.discount ?? ''} maxLength={12} onChange={e => setRows(r => r.map(x => x.key === row.key && x.selection ? { ...x, selection: { ...x.selection, discount: e.target.value } } : x))} />{fieldError(`discount-${row.key}`) && <span className="sale-edit-field-error" id={`sale-edit-discount-error-${row.key}`} role="alert">{fieldError(`discount-${row.key}`)}</span>}</label>
          {row.selection?.product.id_surtido && <div className="sale-edit-composition"><Button variant="secondary" size="sm" data-edit-field={`composition-${row.key}`} aria-describedby={fieldError(`composition-${row.key}`) ? `sale-edit-composition-error-${row.key}` : undefined} onClick={() => { const line = row.selection!; setSurtido({ option: { product: line.product, presentation: line.presentation, label: row.text }, key: row.key }) }}>Configurar surtido</Button>{fieldError(`composition-${row.key}`) && <span className="sale-edit-field-error" id={`sale-edit-composition-error-${row.key}`} role="alert">{fieldError(`composition-${row.key}`)}</span>}</div>}
        </li>)}</ul>
        <label>Observación<input value={note} maxLength={100} onChange={e => setNote(e.target.value)} /></label><strong>Total: {total === null ? 'Revisa cantidades, descuentos y composición' : money.format(total)}</strong>
      </fieldset>}
    </form>
  </dialog>{surtido && <SaleSurtidoEditor option={surtido.option} initial={rows.find(r => r.key === surtido.key)?.selection ?? undefined} existing={rows.filter(r => r.key !== surtido.key).flatMap(r => r.selection ? [r.selection] : [])} disabled={saving} onClose={() => setSurtido(null)} onSave={line => {
    const key = surtido.key ?? nextKey.current++
    setRows(r => surtido.key === undefined ? [...r, { key, text: surtido.option.label, selection: line }] : r.map(row => row.key === key ? { ...row, selection: line } : row))
    setSurtido(null); setSearch(''); return null
  }} />}</>, document.body)
}
