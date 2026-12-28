import { createPortal } from 'react-dom'
import { loadCatalogLookups } from '../../catalog-lookups/api/catalogLookupsApi'
import type { CatalogLookups } from '../../catalog-lookups/api/catalogLookupsApi'
import { clearCatalogLookupCache } from '../../../shared/cache/catalogLookupCache'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { useProductNames } from '../../products/hooks/useProductNames'
import { filterProductNames } from '../../products/api/searchProducts'
import { listInventory } from '../api/inventoryApi'
import type { InventoryPageData } from '../api/inventoryApi'
import './InventoryPage.css'
import { RestockListDialog } from '../components/RestockListDialog'
import { Button } from '../../../shared/ui/Button'

const totalMoney = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ', maximumFractionDigits: 6 })
const desktopUnitMoney = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ', maximumFractionDigits: 4 })

type StockFilter = '' | 'bajo' | 'agotado' | 'reponer' | 'sin30' | 'sin60' | 'sin90'
// «Sin movimiento N días» va al servidor como diasSinVenta; los demás como estadoStock.
const stockQuery = (filter: StockFilter) => filter.startsWith('sin')
  ? { diasSinVenta: Number(filter.slice(3)) as 30 | 60 | 90 } : { estadoStock: filter || undefined }
const stockOptions = <>
  <option value="">Todos</option><option value="bajo">Stock bajo</option><option value="agotado">Agotados</option><option value="reponer">Por reponer</option>
  <option value="sin30">Sin movimiento 30 días</option><option value="sin60">Sin movimiento 60 días</option><option value="sin90">Sin movimiento 90 días</option>
</>
const saleDate = new Intl.DateTimeFormat('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' })
// Último movimiento: «20/12/2026 · hace 8 días», «Hoy», «Ayer» o «Sin ventas».
function lastSaleText(value: string | null | undefined) {
  if (!value) return 'Sin ventas'
  const date = new Date(value)
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.max(0, Math.round((start(new Date()) - start(date)) / 86400000))
  return `${saleDate.format(date)} · ${days === 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`}`
}

// Pedido externo (aviso de stock) para abrir Inventario buscando un producto; key distingue clics repetidos.
export type InventorySearchRequest = { text: string; key: number }

export function InventoryPage({ searchRequest }: { searchRequest?: InventorySearchRequest | null }) {
  const { session, logout } = useAuth()
  const [totalVisible, setTotalVisible] = useState(false)
  const [stockFilter, setStockFilter] = useState<StockFilter>('')
  const [restockOpen, setRestockOpen] = useState(false)
  const [draftStock, setDraftStock] = useState<StockFilter>('')
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 800px)').matches)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draftCategory, setDraftCategory] = useState('')
  const [draftBrand, setDraftBrand] = useState('')
  const filterDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 800px)')
    const update = () => { setIsMobile(media.matches); if (!media.matches) setFiltersOpen(false) }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (!filtersOpen) return
    const dialog = filterDialog.current
    const previousFocus = document.activeElement
    dialog?.showModal()
    return () => { dialog?.close(); if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus() }
  }, [filtersOpen])
  const [categoryId, setCategoryId] = useState<number>()
  const [brandId, setBrandId] = useState<number>()
  const [lookups, setLookups] = useState<CatalogLookups>({ categories: [], brands: [] })
  const [lookupLoading, setLookupLoading] = useState(true)
  const [lookupError, setLookupError] = useState('')
  const [data, setData] = useState<InventoryPageData | null>(null)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const names = useProductNames(revision)
  const suggestions = filterProductNames(names.items, query)
  const token = session?.token
  const allowed = session?.user.role === 'ADMINISTRADOR'

  useEffect(() => {
    if (!token || !allowed) return
    let active = true
    async function load() {
      setLookupLoading(true); setLookupError('')
      try {
        const result = await loadCatalogLookups(token!)
        if (active) setLookups(result)
      } catch (failure) {
        if (!active) return
        if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
        else setLookupError(failure instanceof Error ? failure.message : 'No se pudieron cargar categorías y marcas.')
      } finally { if (active) setLookupLoading(false) }
    }
    void load()
    return () => { active = false }
  }, [token, allowed, revision, logout])

  useEffect(() => {
    if (!token || !allowed) return
    const controller = new AbortController()
    setLoading(true); setError(''); setData(null)
    void listInventory(page, text, token, controller.signal, { idCategoria: categoryId, idMarca: brandId, ...stockQuery(stockFilter) }).then(result => {
      if (!controller.signal.aborted) setData(result)
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setError(failure instanceof Error ? failure.message : 'No se pudo cargar el inventario.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, allowed, page, text, categoryId, brandId, revision, logout, stockFilter])
  const restockUnauthorized = useCallback(() => { setRestockOpen(false); logout('La sesión ya no es válida.') }, [logout])

  // Cada pedido se aplica una sola vez. Se quitan los demás filtros para que el producto buscado no quede oculto.
  const [appliedSearch, setAppliedSearch] = useState<number>()
  if (searchRequest && searchRequest.key !== appliedSearch) {
    setAppliedSearch(searchRequest.key)
    setQuery(searchRequest.text); setText(searchRequest.text); setPage(1); setSuggestionsOpen(false)
    setCategoryId(undefined); setBrandId(undefined); setStockFilter('')
  }

  function activateSearch(_mode: 'product' | 'category' | 'brand') { setPage(1) }
  if (!allowed) return null
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 25))
  const headerTarget = document.getElementById('staff-inventory-search')
  const toolbar = (
<div className="inventory-toolbar">
      <div className="inventory-search" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSuggestionsOpen(false)
      }}>
      <label htmlFor="inventory-search">Producto</label>
        <input id="inventory-search" type="search" maxLength={100} value={query}
          placeholder={isMobile ? 'Buscar producto' : 'Nombre o código de barras'} aria-expanded={suggestionsOpen && query.trim().length >= 3}
          aria-controls="inventory-suggestions" onFocus={() => setSuggestionsOpen(true)}
          onKeyDown={event => {
            if (event.key === 'Escape') setSuggestionsOpen(false)
            if (event.key === 'Enter') { activateSearch('product'); setText(query.trim()); setPage(1); setSuggestionsOpen(false) }
          }}
          onChange={event => {
            const value = event.target.value
            activateSearch('product'); setQuery(value); setSuggestionsOpen(true)
            if (!value.trim()) { setText(''); setPage(1) }
          }} />
      {suggestionsOpen && query.trim().length >= 3 && <div id="inventory-suggestions" className="inventory-suggestions">
        {names.loading ? <p role="status">Cargando productos…</p>
          : names.error ? <p role="alert">{names.error}</p>
          : suggestions.length ? <ul aria-label="Productos sugeridos">{suggestions.map(item => <li key={item.idProducto}>
            <button type="button" onClick={() => {
              activateSearch('product'); setQuery(item.nombre); setText(item.nombre); setPage(1); setSuggestionsOpen(false)
            }}>{item.nombre}</button>
          </li>)}</ul> : <p role="status">No se encontraron productos.</p>}
      </div>}
      </div>
      {!isMobile && <>
        <label>Categoría<select value={categoryId ?? ''} disabled={lookupLoading || !!lookupError} onChange={e => {
          const id = e.target.value ? Number(e.target.value) : undefined
          setCategoryId(id)
          if (brandId && id && !lookups.brands.some(b => b.idMarca === brandId && b.idCategoria === id)) setBrandId(undefined)
          setPage(1)
        }}><option value="">Todas</option>{lookups.categories.map(c => <option key={c.idCategoria} value={c.idCategoria}>{c.nombre}</option>)}</select></label>
        <label>Marca<select value={brandId ?? ''} disabled={lookupLoading || !!lookupError} onChange={e => { setBrandId(e.target.value ? Number(e.target.value) : undefined); setPage(1) }}>
          <option value="">Todas</option>{lookups.brands.filter(b => !categoryId || b.idCategoria === categoryId).map(b => <option key={b.idMarca} value={b.idMarca}>{b.nombre}</option>)}</select></label>
      </>}
      {!isMobile && <label>Existencia<select value={stockFilter} onChange={e => {
        setStockFilter(e.target.value as StockFilter); setPage(1)
      }}>
        {stockOptions}
      </select></label>}
      {!isMobile && <RefreshButton loading={loading || names.loading || lookupLoading} label="Actualizar inventario"
        onClick={() => { clearCatalogLookupCache(); setRevision(value => value + 1) }} />}
      {isMobile && <button type="button" className="inventory-filter-button" aria-label="Abrir filtros de inventario" aria-haspopup="dialog" onClick={() => {
        setDraftCategory(categoryId ? String(categoryId) : ''); setDraftBrand(brandId ? String(brandId) : ''); setDraftStock(stockFilter); setFiltersOpen(true)
      }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 5h18M6 11h12M9 17h6" /></svg>
        <span>{Number(!!categoryId) + Number(!!brandId) + Number(!!stockFilter)}</span>
      </button>}    </div>
  )
  const pagination = <nav className="inventory-pagination" aria-label="Páginas de inventario">
        <button className="icon-btn icon-btn-outline" type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} aria-label="Página anterior" title="Página anterior"><span aria-hidden="true">←</span></button>
        <span>Página {page} de {pages}</span>
        <button className="icon-btn icon-btn-outline" type="button" disabled={page >= pages || page >= 100000} onClick={() => setPage(value => value + 1)} aria-label="Página siguiente" title="Página siguiente"><span aria-hidden="true">→</span></button>
      </nav>
  return <section className="inventory-page" aria-label="Consulta de inventario" aria-busy={loading}>
    {isMobile && headerTarget && createPortal(<div className="inventory-mobile-heading"><h2>Inventario</h2><RefreshButton label="Actualizar inventario" loading={loading || lookupLoading} onClick={() => { clearCatalogLookupCache(); setRevision(value => value + 1) }} /></div>, headerTarget)}


    {filtersOpen && createPortal(<dialog ref={filterDialog} className="inventory-filter-dialog" aria-labelledby="inventory-filter-title" onCancel={event => { event.preventDefault(); setFiltersOpen(false) }}>
      <div className="inventory-filter-grip" aria-hidden="true" />
      <div className="inventory-filter-title"><h2 id="inventory-filter-title">Filtros</h2><button className="icon-btn" type="button" aria-label="Cerrar filtros" onClick={() => setFiltersOpen(false)}>×</button></div>
      {lookupError && <p role="alert">{lookupError}</p>}
      <label>Categoría<select value={draftCategory} disabled={lookupLoading || !!lookupError} onChange={event => {
        setDraftCategory(event.target.value)
        if (draftBrand && event.target.value && !lookups.brands.some(brand => brand.idMarca === Number(draftBrand) && brand.idCategoria === Number(event.target.value))) setDraftBrand('')
      }}><option value="">Todas</option>{lookups.categories.map(category => <option key={category.idCategoria} value={category.idCategoria}>{category.nombre}</option>)}</select></label>
      <label>Marca<select value={draftBrand} disabled={lookupLoading || !!lookupError} onChange={event => setDraftBrand(event.target.value)}><option value="">Todas</option>{lookups.brands.filter(brand => !draftCategory || brand.idCategoria === Number(draftCategory)).map(brand => <option key={brand.idMarca} value={brand.idMarca}>{brand.nombre}</option>)}</select></label>
      <label>Existencia<select value={draftStock} onChange={event => setDraftStock(event.target.value as StockFilter)}>
        {stockOptions}</select></label>
      <div className="inventory-filter-actions"><Button variant="secondary" onClick={() => { setDraftCategory(''); setDraftBrand(''); setDraftStock('') }}>Limpiar</Button><Button variant="primary" disabled={lookupLoading || !!lookupError} onClick={() => {
        setCategoryId(draftCategory ? Number(draftCategory) : undefined); setBrandId(draftBrand ? Number(draftBrand) : undefined); setStockFilter(draftStock)
        setPage(1); setFiltersOpen(false)
      }}>Aplicar</Button></div>
    </dialog>, document.body)}
    {toolbar}
    {restockOpen && token && <RestockListDialog token={token} filters={{ texto: text, idCategoria: categoryId, idMarca: brandId }} onClose={() => setRestockOpen(false)} onUnauthorized={restockUnauthorized} />}
    {loading ? <p role="status">Cargando inventario…</p> : error ? <div role="alert">
      <p>{error}</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Reintentar</Button>
    </div> : data && <>
      {!isMobile && <>
        <div className="inventory-metric-grid">
          <article><span>Productos</span><strong>{data.total}</strong><small>de {data.totalProductos ?? data.total} en los filtros</small></article>
          <article><span>Valor total del inventario</span><div className="inventory-metric-amount">
            <strong>{totalVisible ? totalMoney.format(data.valorInventarioTotal) : 'Q ••••••'}</strong>
            <button type="button" className="inventory-total-toggle" aria-label={totalVisible ? 'Ocultar total del inventario' : 'Mostrar total del inventario'}
              aria-pressed={totalVisible} onClick={() => setTotalVisible(v => !v)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
                {!totalVisible && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div><small>a costo, según filtros</small></article>
          <article className="inventory-metric-low"><span>Stock bajo</span><strong>{data.productosStockBajo ?? '—'}</strong><small>por debajo del mínimo</small></article>
          <article className="inventory-metric-empty"><span>Agotados</span><strong>{data.productosAgotados ?? '—'}</strong><small>existencia en 0</small></article>
        </div>
        {lookupError && <p role="alert">{lookupError}</p>}
      </>}
      <div className="inventory-results-heading">
        <p role="status" className="inventory-product-count"><span>Productos</span><strong>{data.total}</strong></p>
      <div className="inventory-value-summary" role="status">
        <div><span>{text || categoryId || brandId ? 'Valor del inventario filtrado' : 'Valor total del inventario'}</span>
          <div className="inventory-total-visibility">
            <strong id="inventory-total" aria-label={totalVisible ? undefined : 'Total oculto'}>
              {totalVisible ? (typeof data.valorInventarioTotal === 'number' && Number.isFinite(data.valorInventarioTotal) ? totalMoney.format(data.valorInventarioTotal) : 'No disponible') : 'Q ••••••'}
            </strong>
            <button type="button" className="inventory-total-toggle" onClick={() => setTotalVisible(value => !value)}
              aria-label={totalVisible ? 'Ocultar total del inventario' : 'Mostrar total del inventario'}
              title={totalVisible ? 'Ocultar total' : 'Mostrar total'} aria-pressed={totalVisible} aria-controls="inventory-total">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
                {!totalVisible && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
        </div>
      </div>
      </div>
      {/* Por reponer (stock bajo y agotados): botón para armar y compartir la lista de compra. */}
      {stockFilter === 'reponer' && data.total > 0 && <div className="inventory-restock-bar">
        <p><strong>{data.total}</strong> {data.total === 1 ? 'producto por reponer' : 'productos por reponer'}</p>
        <button type="button" className="inventory-restock-open" aria-haspopup="dialog" onClick={() => setRestockOpen(true)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01" /></svg>Lista de compra</button>
      </div>}
      {data.items.length ? <div className="inventory-table-scroll" role="region" aria-label="Tabla de inventario" tabIndex={0}>
        <table>
          <caption className="sr-only">Existencias, costo promedio y valor del inventario por producto</caption>
          <thead><tr><th scope="col">Código de barras</th><th scope="col">Producto</th><th scope="col">Marca</th>
            <th scope="col" className="inventory-number">Existencia</th><th scope="col" className="inventory-number">Costo unitario</th><th scope="col" className="inventory-number">Costo total</th><th scope="col">Último movimiento</th></tr></thead>
          <tbody>{data.items.map(item => <tr key={item.idProducto}>
            <td data-label="Código" className="inventory-barcode">{item.codigoBarra || 'Sin código'}</td><td data-label="Producto"><strong>{item.nombre}</strong>{!isMobile && item.categoria && <small className="inventory-product-category">{item.categoria}</small>}</td><td data-label="Marca">{item.marca}</td>
            <td data-label="Existencia" className="inventory-number">{item.stock.toLocaleString('es-GT')}</td>
            <td data-label="Costo unitario" className="inventory-number">{item.precioPromedioCompra === null ? '—' : (isMobile ? money : desktopUnitMoney).format(item.precioPromedioCompra)}</td>
            <td data-label="Costo total" className="inventory-number">{item.valorInventario === null ? '—' : totalMoney.format(item.valorInventario)}
              {!isMobile && item.valorInventario !== null && data.valorInventarioTotal > 0 &&
                <div className="inventory-value-bar" role="img" aria-label={(item.valorInventario / data.valorInventarioTotal * 100).toFixed(2) + ' % del valor del inventario filtrado'}
                  title={(item.valorInventario / data.valorInventarioTotal * 100).toFixed(2) + ' % del inventario'}>
                  <span style={{ width: Math.max(0, Math.min(100, item.valorInventario / data.valorInventarioTotal * 100)) + '%' }} />
                </div>}
            </td>
            <td data-label="Último movimiento" className={item.ultimaVenta ? 'inventory-last-sale' : 'inventory-last-sale is-never'}>{lastSaleText(item.ultimaVenta)}</td>
          </tr>)}</tbody>
        </table>
        {isMobile && pages > 1 && pagination}
      </div> : <p>No hay productos{ text ? ' que coincidan con la búsqueda' : ' en esta página'}.</p>}
      {/* PC: las páginas van debajo de la tabla. Teléfono: van dentro de la lista, después de la última tarjeta. */}
      {pages > 1 && (!isMobile || !data.items.length) && pagination}
    </>}
  </section>
}
