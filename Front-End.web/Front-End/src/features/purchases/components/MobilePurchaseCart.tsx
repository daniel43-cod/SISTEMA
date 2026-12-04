import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { filterProductNames } from '../../products/api/searchProducts'
import type { ProductSuggestion } from '../../products/api/searchProducts'
import type { PurchaseLine } from '../types/purchase'
import { PurchaseUnitCost } from './PurchaseUnitCost'
import { amountCents } from '../utils/purchaseValidation'
import { PurchaseCheckoutDialog } from './PurchaseCheckoutDialog'
import { Button } from '../../../shared/ui/Button'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function MobilePurchaseCart({ products, lines, onChange, onSupplier, total, paid, onPaid, saving, onClose, onRegister, formError, uncertain }: {
  products: ProductSuggestion[]; lines: PurchaseLine[]; onChange: (lines: PurchaseLine[]) => void
  onSupplier: () => void; onClose: () => void; total: number; paid: string; onPaid: (value: string) => void; saving: boolean
  onRegister: (event: React.FormEvent<HTMLFormElement>) => void; formError: string; uncertain: boolean
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [draft, setDraft] = useState<PurchaseLine | null>(null)
  const [error, setError] = useState('')
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const quantityInput = useRef<HTMLInputElement>(null)
  const draftOpen = draft !== null
  useEffect(() => {
    if (!draftOpen) return
    const element = overlay.current
    const viewport = window.visualViewport
    const overflow = document.body.style.overflow
    const previous = document.activeElement
    const position = () => {
      element?.style.setProperty('--purchase-product-top', `${viewport?.offsetTop ?? 0}px`)
      element?.style.setProperty('--purchase-product-height', `${viewport?.height ?? window.innerHeight}px`)
    }
    position(); document.body.style.overflow = 'hidden'; quantityInput.current?.focus({ preventScroll: true })
    viewport?.addEventListener('resize', position); viewport?.addEventListener('scroll', position); window.addEventListener('resize', position)
    return () => {
      viewport?.removeEventListener('resize', position); viewport?.removeEventListener('scroll', position); window.removeEventListener('resize', position)
      document.body.style.overflow = overflow
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [draftOpen])
  const selected = lines.filter(line => line.idProducto > 0)
  const options = filterProductNames(products.filter(p => !selected.some(line => line.idProducto === p.idProducto)), query)
  function choose(product: ProductSuggestion) {
    setDraft({ idProducto: product.idProducto, nombre: product.nombre, cantidad: '', total: '' })
    setQuery(''); setError('')
  }
  function finish() {
    if (!draft) return
    if (!/^\d+$/.test(draft.cantidad) || Number(draft.cantidad) < 1 || Number(draft.cantidad) > 2147483647 ||
      (amountCents(draft.total) ?? 0) <= 0) { setError('Ingresa unidades válidas y el total de la línea.'); return }
    const next = selected.some(line => line.idProducto === draft.idProducto)
      ? selected.map(line => line.idProducto === draft.idProducto ? draft : line) : [...selected, draft]
    onChange(next); setDraft(null); requestAnimationFrame(() => search.current?.focus())
  }
  function quantity(line: PurchaseLine, delta: number) {
    const value = Number(line.cantidad) + delta
    if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) return
    // El total de línea sigue siendo el importe ingresado, independiente de las unidades.
    onChange(selected.map(row => row.idProducto === line.idProducto ? { ...row, cantidad: String(value) } : row))
  }
  return <div className="purchase-mobile-cart">
    <div className="purchase-cart-header">
    <div className="purchase-cart-top">
      <Button variant="text" onClick={onSupplier}>Ver proveedor</Button>
      <p>Total<strong>{money.format(total / 100)}</strong></p>
      <Button variant="primary" className="purchase-primary" disabled={!selected.length || saving} onClick={() => setCheckoutOpen(true)}>Pagar</Button>
      <button type="button" className="purchase-cart-close icon-btn" aria-label="Cerrar formulario" title="Cerrar formulario" disabled={saving} onClick={onClose}>×</button>
    </div>
    <div className="purchase-cart-search">
      <input ref={search} aria-label="Buscar producto" placeholder="Buscar producto" value={query}
        role="combobox" aria-expanded={options.length > 0} aria-controls="purchase-cart-options"
        aria-activedescendant={options.length ? 'purchase-cart-option-' + active : undefined}
        onChange={e => { setQuery(e.target.value); setActive(0) }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') { e.preventDefault(); if (options[active]) choose(options[active]) }
          if (e.key === 'Escape') setQuery('')
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault(); setActive(v => options.length ? (v + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length : 0)
          }
        }} />
      {query.trim().length >= 3 && <ul id="purchase-cart-options" role="listbox">
        {options.map((p, i) => <li key={p.idProducto} id={'purchase-cart-option-' + i} role="option" aria-selected={i === active}>
          <button type="button" onClick={() => choose(p)}>{p.nombre}</button>
        </li>)}
        {!options.length && <li>No hay productos disponibles que coincidan.</li>}
      </ul>}
    </div>
    </div>
    <div className="purchase-cart-body">
    <h3>Carrito ({selected.length})</h3>
    {selected.map(line => <article className="purchase-cart-card" key={line.idProducto}>
      <div><strong>{line.nombre}</strong><strong>{money.format((amountCents(line.total) ?? 0) / 100)}</strong></div>
      <p>Costo unitario (estimado): <PurchaseUnitCost line={line} /></p>
      <div className="purchase-cart-controls">
        <button className="stepper-btn" type="button" aria-label={'Reducir unidades de ' + line.nombre} onClick={() => quantity(line, -1)}>−</button>
        <strong>{line.cantidad}</strong>
        <button className="stepper-btn" type="button" aria-label={'Aumentar unidades de ' + line.nombre} onClick={() => quantity(line, 1)}>+</button>
        <Button variant="secondary" size="sm" onClick={() => { setDraft({ ...line }); setError('') }}>Editar</Button>
        <button type="button" aria-label={'Quitar ' + line.nombre} onClick={() => onChange(selected.filter(p => p.idProducto !== line.idProducto))}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg>
        </button>
      </div>
    </article>)}
    </div>
    {checkoutOpen && <PurchaseCheckoutDialog total={total} paid={paid} onPaid={onPaid} saving={saving} uncertain={uncertain} error={formError} onRegister={onRegister} onClose={() => setCheckoutOpen(false)} />}
    {draft && createPortal(<div ref={overlay} className="purchase-cart-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="purchase-cart-editor-title" onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); setDraft(null) }
        if (e.key === 'Enter') { e.preventDefault(); finish() }
        if (e.key === 'Tab') {
          const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('input, button'))
          const first = controls[0], last = controls[controls.length - 1]
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
        }
      }}>
        <h3 id="purchase-cart-editor-title">{draft.nombre}</h3>
        <div className="purchase-cart-editor-fields"><label>Unidades recibidas<input ref={quantityInput} inputMode="numeric" value={draft.cantidad} onChange={e => setDraft({ ...draft, cantidad: e.target.value })} /></label>
        <label>Total de línea (Q)<input inputMode="decimal" value={draft.total} onChange={e => setDraft({ ...draft, total: e.target.value })} /></label></div>
        <p>Costo unitario (estimado): <PurchaseUnitCost line={draft} /></p>
        {error && <p role="alert">{error}</p>}
        <div className="purchase-cart-editor-actions"><Button variant="secondary" onClick={() => setDraft(null)}>Cancelar</Button><Button variant="primary" onClick={finish}>Agregar</Button></div>
      </section>
    </div>, document.body)}
  </div>
}
