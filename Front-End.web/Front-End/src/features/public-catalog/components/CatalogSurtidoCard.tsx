import { useId, useState } from 'react'
import type { PublicSurtido, SurtidoCatalogSelection } from '../types/product'
import { surtidoCatalogSelections } from '../utils/surtidoSelection'
import type { SurtidoCatalogInputs } from '../utils/surtidoSelection'
import { CatalogImage } from './CatalogImage'
import './CatalogSurtidoCard.css'
import { CatalogPresentationPicker, useCatalogMobile } from './CatalogPresentationPicker'
import { catalogPresentations } from '../utils/catalogPresentation'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
function SurtidoQuantityStepper({ label, value, max, disabled, inputId, errorId, onRequireQuantity, onChange }: {
  label: string; value: string; max: number; disabled?: boolean; onChange: (value: string) => void
  inputId?: string; errorId?: string; onRequireQuantity?: () => void
}) {
  const quantity = Math.min(max, Math.max(0, Math.trunc(Number(value) || 0)))
  return <div className="catalog-surtido-stepper">
    <button type="button" className="stepper-btn" aria-label={`Reducir ${label}`} disabled={disabled || (!onRequireQuantity && quantity === 0)}
      onClick={onRequireQuantity ?? (() => onChange(String(quantity - 1)))}>−</button>
    <input id={inputId} type="text" inputMode="numeric" aria-label={label} value={value} disabled={disabled} placeholder="0"
      aria-invalid={errorId ? true : undefined} aria-describedby={errorId} readOnly={!!onRequireQuantity}
      onClick={onRequireQuantity}
      onChange={event => {
        const next = event.target.value
        if (/^[0-9]*$/.test(next) && Number(next) <= max) onChange(next)
      }} />
    <button type="button" className="stepper-btn" aria-label={`Aumentar ${label}`} disabled={disabled || (!onRequireQuantity && quantity >= max)}
      onClick={onRequireQuantity ?? (() => onChange(String(quantity + 1)))}>+</button>
  </div>
}

// Debajo de la cantidad del surtido: cuántas unidades debe elegir, cuántas le faltan o si se pasó.
function SurtidoUnitsMessage({ required, total }: { required: number; total: number }) {
  const units = (n: number) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`
  const missing = required - total
  const [text, tone] = total === 0 ? [`Debes elegir ${units(required)} en total.`, 'info']
    : missing > 0 ? [`Te faltan ${units(missing)}.`, 'info']
      : missing < 0 ? [`Te pasaste por ${units(-missing)}.`, 'error']
        : [`¡Listo! ${total} de ${units(required)}.`, 'ok']
  return <small className={`public-surtido-need public-surtido-need-${tone}`} aria-live="polite">{text}</small>
}

export function CatalogSurtidoCard({ product, actionLabel, onAdd, initial = [], disabled = false, lockedIds = [], compactSale = false, quantitySteppers = false, presentationButtons = false, inCart }: {
  product: PublicSurtido; actionLabel: string; disabled?: boolean; lockedIds?: number[]; initial?: SurtidoCatalogSelection[]
  compactSale?: boolean
  quantitySteppers?: boolean
  // Catálogo público: presentaciones como botones (2 por línea) con el precio de la elegida, igual que en la
  // tarjeta del producto, en lugar de la lista desplegable. inCart da la cantidad que ya hay en el carrito.
  presentationButtons?: boolean
  inCart?: (idProductoPresentacion: number) => number
  onAdd: (selections: SurtidoCatalogSelection[]) => string | null
}) {
  const [values, setValues] = useState<SurtidoCatalogInputs>(() => Object.fromEntries(initial.map(s => [s.idProductoPresentacion,
    { cantidad: String(s.cantidad), productos: Object.fromEntries(s.componentes.map(c => [c.idProducto, String(c.cantidad)])) }])))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [missingQuantityId, setMissingQuantityId] = useState<number | null>(null)
  const cardId = useId()
  const mobile = useCatalogMobile()
  const compact = compactSale && mobile
  const [selectedId, setSelectedId] = useState(() => presentationButtons
    ? String((product.presentaciones.find(p => p.disponible) ?? product.presentaciones[0]).idProductoPresentacion) : '')
  const single = mobile || presentationButtons
  const selected = product.presentaciones.find(p => String(p.idProductoPresentacion) === selectedId)
  const visible = presentationButtons ? (selected ? [selected] : [])
    : mobile && !selected && !compact ? product.presentaciones.slice(0, 1) : catalogPresentations(product.presentaciones, selectedId, mobile)
  function change(id: number, quantity?: string, component?: number, value = '') {
    setValues(previous => {
      const prior = previous[id] ?? { cantidad: '', productos: {} }
      return { ...previous, [id]: { cantidad: quantity ?? prior.cantidad, productos: component === undefined ? prior.productos : { ...prior.productos, [component]: value } } }
    }); setError(''); setMessage('')
  }
  return <li className={`public-category-card catalog-surtido-card${compact ? ' sale-catalog-compact-card' : ''}`}>
    <CatalogImage url={product.urlImagen} name={product.nombre} kind="productos" />
    <h2>{product.nombre}</h2><span className="catalog-surtido-label">Surtido</span>
    {presentationButtons ? <>
      {product.presentaciones.length > 1 && <div className="public-product-options" role="group" aria-label={'Presentaciones de ' + product.nombre}>
        {product.presentaciones.map(option => {
          const count = inCart?.(option.idProductoPresentacion) ?? 0
          return <button key={option.idProductoPresentacion} type="button" title={option.nombre} disabled={disabled}
            aria-pressed={String(option.idProductoPresentacion) === selectedId} className={option.disponible ? undefined : 'is-unavailable'}
            aria-label={option.nombre + (option.disponible ? '' : ', agotado') + (count ? `, ${count} en el carrito` : '')}
            onClick={() => { setSelectedId(String(option.idProductoPresentacion)); setError(''); setMessage('') }}>
            <span className="public-product-option-name">{option.nombre}</span>
            {count > 0 && <span className="public-product-option-count" aria-hidden="true">{count}</span>}
          </button>
        })}
      </div>}
      {selected && <div className="public-product-price">
        <span>{selected.nombre}</span><strong>{money.format(selected.precio)}</strong>
      </div>}
      {selected && !selected.disponible && <p className="public-product-unavailable">Agotado</p>}
    </> : mobile && <CatalogPresentationPicker name={product.nombre} items={product.presentaciones} value={selectedId} disabled={disabled} showStockBorder={compact} onChange={id => { setSelectedId(id); setError(''); setMessage('') }} />}
    {visible.map(p => {
      const current = values[p.idProductoPresentacion] ?? { cantidad: '', productos: {} }
      const total = Object.values(current.productos).reduce((sum, v) => sum + (Number(v) || 0), 0)
      const required = (Number(current.cantidad) || 0) * p.unidadesEquivalentes
      const locked = lockedIds.includes(p.idProductoPresentacion)
      const quantityInputId = `${cardId}-cantidad-${p.idProductoPresentacion}`
      const quantityErrorId = missingQuantityId === p.idProductoPresentacion ? `${quantityInputId}-error` : undefined
      const requireQuantity = Number(current.cantidad) > 0 ? undefined : () => {
        setMissingQuantityId(p.idProductoPresentacion)
        document.getElementById(quantityInputId)?.focus()
      }
      return <fieldset key={p.idProductoPresentacion} disabled={disabled || locked || !p.disponible || (mobile && !selected)} className="catalog-surtido-presentation" onKeyDown={event => {
        if (!(event.target instanceof HTMLInputElement) || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey || !['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
        event.preventDefault()
        const fields = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>('input:not(:disabled)'))
        const i = fields.indexOf(event.target); const delta = event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1
        const next = fields[Math.max(0, Math.min(fields.length - 1, i + delta))]; next?.focus(); next?.select()
      }}>
        <legend className={presentationButtons ? 'public-catalog-sr-only' : undefined}>{compact ? 'Cantidad y composición' : presentationButtons ? 'Cantidad y productos' : mobile && !selected ? 'Elegí una presentación' : `${p.nombre} · ${money.format(p.precio)}`}</legend>
        {/* Catálogo público: cuántos surtidos con la misma barra que el producto; debajo, cuántas unidades
            faltan; y aparte, "Elige los productos". */}
        {presentationButtons ? <>
          <div className="public-product-stepper" role="group" aria-label={`Cantidad de ${product.nombre}, ${p.nombre}`}>
            <button type="button" className="public-product-minus" aria-label={`Quitar un surtido: ${p.nombre}`} disabled={Number(current.cantidad) <= 0}
              onClick={() => change(p.idProductoPresentacion, String(Math.max(0, (Number(current.cantidad) || 0) - 1)))}>−</button>
            <input id={quantityInputId} aria-label={`Cantidad de ${product.nombre}, ${p.nombre}`} inputMode="numeric" maxLength={3} placeholder="0"
              value={current.cantidad} aria-invalid={quantityErrorId ? true : undefined} aria-describedby={quantityErrorId}
              onChange={event => {
                const raw = event.target.value
                if (!/^[0-9]*$/.test(raw) || Number(raw) > 999) return
                if (Number(raw) > 0 && quantityErrorId) setMissingQuantityId(null)
                change(p.idProductoPresentacion, raw)
              }} />
            <button type="button" className="public-product-plus" aria-label={`Agregar un surtido: ${p.nombre}`} disabled={Number(current.cantidad) >= 999}
              onClick={() => {
                if (quantityErrorId) setMissingQuantityId(null)
                change(p.idProductoPresentacion, String(Math.min(999, (Number(current.cantidad) || 0) + 1)))
              }}>+</button>
          </div>
          {quantityErrorId
            ? <small id={quantityErrorId} className="public-surtido-need public-surtido-need-error" role="alert">Primero ingresa cuántos surtidos quieres.</small>
            : required > 0 && <SurtidoUnitsMessage required={required} total={total} />}
          <p className="public-surtido-products-title">Elige los productos</p>
        </> : quantitySteppers ? <div className="catalog-surtido-quantity-row">
          <span>Cantidad</span>
          <div className="catalog-surtido-quantity-field">
            <SurtidoQuantityStepper label={`Cantidad de ${product.nombre}, ${p.nombre}`} value={current.cantidad}
              max={999} inputId={quantityInputId} errorId={quantityErrorId} onChange={value => {
                if (Number(value) > 0 && quantityErrorId) setMissingQuantityId(null)
                change(p.idProductoPresentacion, value)
              }} />
            {quantityErrorId && <small id={quantityErrorId} role="alert">Ingresa la cantidad</small>}
          </div>
        </div> : compact ? <div className="public-quantity" role="group" aria-label={`Cantidad de ${product.nombre}`}>
          <button className="stepper-btn" type="button" aria-label="Reducir cantidad" disabled={Number(current.cantidad) <= 0}
            onClick={() => change(p.idProductoPresentacion, String(Math.max(0, (Number(current.cantidad) || 0) - 1)))}>−</button>
          <input aria-label="Cantidad" inputMode="numeric" value={current.cantidad}
            onChange={e => change(p.idProductoPresentacion, e.target.value)} />
          <button className="stepper-btn" type="button" aria-label="Aumentar cantidad" disabled={Number(current.cantidad) >= 999}
            onClick={() => change(p.idProductoPresentacion, String(Math.min(999, (Number(current.cantidad) || 0) + 1)))}>+</button>
        </div> : <label>Cantidad<input type="number" inputMode="numeric" min="0" max="999" step="1" value={current.cantidad}
          onChange={e => change(p.idProductoPresentacion, e.target.value)} /></label>}
        {product.productos.map(c => quantitySteppers ? <div className="catalog-surtido-component catalog-surtido-quantity-row" key={c.idProducto}>
          <span>{c.nombre}{!c.disponible && <small>No disponible</small>}</span>
          <SurtidoQuantityStepper label={`${product.nombre}, ${p.nombre}: unidades de ${c.nombre}`}
            value={current.productos[c.idProducto] ?? ''} max={2147483647} disabled={!c.disponible} onRequireQuantity={requireQuantity}
            onChange={value => change(p.idProductoPresentacion, undefined, c.idProducto, value)} />
        </div> : <label className="catalog-surtido-component" key={c.idProducto}>
          <span>{c.nombre}{!c.disponible && <small>No disponible</small>}</span>
          <input type="number" inputMode="numeric" min="0" max="2147483647" step="1" aria-label={`${product.nombre}, ${p.nombre}: unidades de ${c.nombre}`}
            value={current.productos[c.idProducto] ?? ''} disabled={!c.disponible} onChange={e => change(p.idProductoPresentacion, undefined, c.idProducto, e.target.value)} />
        </label>)}
        {!presentationButtons && <small aria-live="polite">{total} de {required} unidades</small>}
        {locked && <small>Ya está en la venta. Editala desde Nueva venta.</small>}
        {!p.disponible && <small>No disponible</small>}
        {compact && <output className="sale-catalog-line-total" aria-label={'Total de ' + product.nombre}>
          {money.format(/^\d{1,3}$/.test(current.cantidad) ? Math.round(p.precio * 100) * Number(current.cantidad) / 100 : 0)}
        </output>}
      </fieldset>
    })}
    {error && <p role="alert" className="sale-catalog-error">{error}</p>}
    {message && <p role="status" className={presentationButtons ? 'public-surtido-added' : undefined}>{message}</p>}
    <button type="button" className="sale-catalog-add public-checkout-confirm" disabled={disabled || (single && (!selected || !selected.disponible || lockedIds.includes(selected.idProductoPresentacion))) || product.presentaciones.every(p => !p.disponible || lockedIds.includes(p.idProductoPresentacion))}
      onClick={() => {
        try {
          const selections = surtidoCatalogSelections(product, Object.fromEntries(Object.entries(values).filter(([id]) => !lockedIds.includes(Number(id)) && (!single || id === selectedId))))
          const failure = onAdd(selections)
          if (failure) setError(failure)
          else {
            setError(''); setMessage(presentationButtons ? 'Producto agregado correctamente.' : 'Surtido agregado correctamente.')
            // Catálogo público: los campos quedan limpios para armar otro surtido.
            if (presentationButtons) {
              setValues(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== selectedId)))
              setMissingQuantityId(null)
            }
          }
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Revisa las cantidades del surtido.') }
      }}>{compact ? <><span aria-hidden="true">＋ </span>Agregar</> : actionLabel}</button>
  </li>
}
