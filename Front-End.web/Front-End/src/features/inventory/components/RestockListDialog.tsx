import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { Button } from '../../../shared/ui/Button'
import { WhatsAppIcon } from '../../sales/components/WhatsAppReceipt'
import { getProductDetail } from '../../products/api/productQueries'
import { listInventory } from '../api/inventoryApi'
import type { InventoryItem } from '../api/inventoryApi'
import { restockMessage } from '../utils/restockMessage'
import './RestockListDialog.css'

// Lista de compra armada con los productos «Por reponer» (stock bajo y agotados) de los filtros actuales.
// Se puede quitar productos y escribir cuánto comprar (número + presentación); luego se comparte por WhatsApp o se copia.
// No guarda nada en el sistema: al cerrar la ventana la lista se descarta.
type Presentation = { id: number; label: string; units: number }
type Row = { item: InventoryItem; quantity: string; presentationId: number | null; presentations: Presentation[] | null }

const MAX_PAGES = 40

const presentationLabel = (description: string | null, units: number) => description?.trim() || `${units} ${units === 1 ? 'unidad' : 'unidades'}`
export function RestockListDialog({ token, filters, onClose, onUnauthorized }: {
  token: string; filters: { texto: string; idCategoria?: number; idMarca?: number }
  onClose: () => void; onUnauthorized: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [copied, setCopied] = useState(false)
  const { texto, idCategoria, idMarca } = filters

  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement
    element?.showModal()
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [])

  // Trae todas las páginas «Por reponer» y luego, de a 4, las presentaciones de cada producto.
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setRows(null); setError('')
    void (async () => {
      try {
        const items: InventoryItem[] = []
        for (let page = 1; page <= MAX_PAGES; page++) {
          const result = await listInventory(page, texto, token, signal, { idCategoria, idMarca, estadoStock: 'reponer' })
          items.push(...result.items)
          if (items.length >= result.total || result.items.length === 0) break
        }
        if (signal.aborted) return
        setRows(items.map(item => ({ item, quantity: '', presentationId: null, presentations: null })))
        let next = 0
        const worker = async () => {
          while (!signal.aborted && next < items.length) {
            const item = items[next++]
            let presentations: Presentation[] = []
            try {
              const detail = await getProductDetail(item.idProducto, token, signal)
              presentations = detail.presentaciones.filter(p => p.activa && p.presentacionActiva)
                .sort((a, b) => a.unidadesEquivalentes - b.unidadesEquivalentes)
                .map(p => ({ id: p.idProductoPresentacion, label: presentationLabel(p.descripcion, p.unidadesEquivalentes), units: p.unidadesEquivalentes }))
            } catch (failure) {
              if (signal.aborted) return
              if (failure instanceof ApiError && failure.status === 401) { onUnauthorized(); return }
            }
            if (signal.aborted) return
            // Por defecto la presentación más grande (normalmente la caja), que es como se suele comprar.
            const largest = presentations.at(-1)?.id ?? null
            setRows(current => current?.map(row => row.item.idProducto === item.idProducto ? { ...row, presentations, presentationId: row.presentationId ?? largest } : row) ?? current)
          }
        }
        await Promise.all([worker(), worker(), worker(), worker()])
      } catch (failure) {
        if (signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onUnauthorized()
        else setError(failure instanceof Error ? failure.message : 'No se pudo armar la lista de compra.')
      }
    })()
    return () => controller.abort()
  }, [token, texto, idCategoria, idMarca, revision, onUnauthorized])

  useEffect(() => { if (!copied) return; const timer = window.setTimeout(() => setCopied(false), 2000); return () => window.clearTimeout(timer) }, [copied])

  const update = (id: number, change: Partial<Row>) => setRows(current => current?.map(row => row.item.idProducto === id ? { ...row, ...change } : row) ?? current)
  const remove = (id: number) => setRows(current => current?.filter(row => row.item.idProducto !== id) ?? current)
  const invalid = rows?.some(row => row.quantity.trim() && !(Number.isInteger(Number(row.quantity)) && Number(row.quantity) > 0)) ?? false
  const message = rows?.length ? restockMessage(rows.map(row => ({ nombre: row.item.nombre, quantity: row.quantity, presentation: row.presentations?.find(p => p.id === row.presentationId)?.label })), new Date()) : ''
  const share = () => { window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer') }
  const copy = () => { void navigator.clipboard?.writeText(message).then(() => setCopied(true)).catch(() => setError('No se pudo copiar. Inténtalo de nuevo.')) }

  return createPortal(<dialog ref={dialog} className="restock-dialog" aria-labelledby="restock-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="restock-grip" aria-hidden="true" />
    <header className="restock-header">
      <div><h2 id="restock-title">Lista de compra</h2>
        <p>{rows ? `${rows.length} ${rows.length === 1 ? 'producto' : 'productos'} por reponer` : 'Buscando productos por reponer…'}</p></div>
      <button type="button" className="restock-close" aria-label="Cerrar lista de compra" onClick={onClose}>×</button>
    </header>
    <div className="restock-body">
      {error ? <div role="alert" className="restock-error"><p>{error}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button></div>
        : !rows ? <p role="status" className="restock-status">Cargando…</p>
        : rows.length === 0 ? <p role="status" className="restock-status">No quedan productos en la lista.</p>
        : <ul className="restock-list" aria-label="Productos de la lista de compra">{rows.map(row => {
          const amount = row.quantity.trim()
          const wrong = !!amount && !(Number.isInteger(Number(amount)) && Number(amount) > 0)
          return <li key={row.item.idProducto}>
            <div className="restock-product">
              <strong>{row.item.nombre}</strong>
              <span className={row.item.stock === 0 ? 'restock-stock is-empty' : 'restock-stock'}>{row.item.stock === 0 ? 'Agotado' : `Hay ${row.item.stock.toLocaleString('es-GT')}${row.item.stockMinimo ? ` · mínimo ${row.item.stockMinimo.toLocaleString('es-GT')}` : ''}`}</span>
            </div>
            <button type="button" className="restock-remove" aria-label={`Quitar ${row.item.nombre} de la lista`} title="Quitar de la lista" onClick={() => remove(row.item.idProducto)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            <div className="restock-quantity">
              <input type="text" inputMode="numeric" maxLength={6} placeholder="Cant." aria-label={`Cantidad a comprar de ${row.item.nombre}`} aria-invalid={wrong}
                value={row.quantity} onChange={event => update(row.item.idProducto, { quantity: event.target.value.replace(/[^0-9]/g, '') })} />
              {row.presentations === null ? <span className="restock-loading">Cargando…</span>
                : row.presentations.length === 0 ? <span className="restock-loading">Sin presentaciones</span>
                : <select aria-label={`Presentación de ${row.item.nombre}`} value={row.presentationId ?? ''} onChange={event => update(row.item.idProducto, { presentationId: Number(event.target.value) })}>
                  {row.presentations.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
            </div>
          </li>
        })}</ul>}
    </div>
    {rows && rows.length > 0 && <footer className="restock-actions">
      <p className="restock-hint">Los productos sin cantidad se envían solo con el nombre.</p>
      <div>
        <button type="button" className="restock-copy" disabled={invalid} onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
        <button type="button" className="restock-whatsapp" disabled={invalid} onClick={share}><WhatsAppIcon />WhatsApp</button>
      </div>
    </footer>}
  </dialog>, document.body)
}
