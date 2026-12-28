import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SaleSurtidoBreakdown } from './SaleSurtidoBreakdown'
import { findBarcode } from '../api/salesApi'
import { BarcodeScanButton } from '../../../shared/barcode/BarcodeScanButton'
import { Button } from '../../../shared/ui/Button'
import { filterSaleOptions, saleOptions } from '../utils/saleSearch'
import type { SaleDraft, SaleOption } from '../utils/saleSearch'
import { saleLineTotal } from '../utils/saleValidation'

const money = (amount: number) => new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(amount)

type Props = {
  isPresentationVisible: (name: string) => boolean
  rows: SaleDraft[]; options: SaleOption[]; token: string; disabled: boolean
  onChoose: (option: SaleOption, quantity: string, discount: string) => boolean; onQuantity: (key: number, quantity: number) => void
  onOpenCatalog: () => void
  onConfigureSurtido: (option: SaleOption) => void
  onRemove: (key: number) => void; onDiscount: (key: number, value: string) => void
  /** Control extra a la par del buscador (p. ej. "Presentaciones visibles"). */
  searchAction?: ReactNode
  /** Si llega, el buscador se muestra ahí (cabecera del teléfono) en lugar de arriba del carrito. */
  searchTarget?: HTMLElement | null
}
export function MobileSaleCart({ rows, options, isPresentationVisible, token, disabled, onChoose, onQuantity, onRemove, onDiscount, onOpenCatalog, onConfigureSurtido, searchAction, searchTarget }: Props) {
  const [query, setQuery] = useState('')
  /** Fila cuyo campo de descuento está abierto (solo pantalla). */
  const [discountEditing, setDiscountEditing] = useState<number | null>(null)
  const [editor, setEditor] = useState<{ option: SaleOption; quantity: string; discount: string } | null>(null)
  /** Ventana de cantidad: campo de descuento abierto (solo pantalla). */
  const [editorDiscountOpen, setEditorDiscountOpen] = useState(false)
  const quantityInput = useRef<HTMLInputElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const editorDialog = useRef<HTMLDialogElement>(null)
  const editingPresentationId = editor?.option.presentation.id_producto_presentacion
  useEffect(() => {
    if (editingPresentationId === undefined) return
    const dialog = editorDialog.current
    const viewport = window.visualViewport
    function positionEditor() {
      const height = viewport?.height ?? window.innerHeight
      const visibleTop = viewport?.offsetTop ?? 0
      dialog?.style.setProperty('--editor-visible-height', `${Math.max(1, height - 24)}px`)
      const dialogHeight = dialog?.getBoundingClientRect().height ?? 0
      // Hoja inferior: pegada al borde de abajo de lo visible (encima del teclado si está abierto).
      const top = visibleTop + Math.max(12, height - dialogHeight)
      dialog?.style.setProperty('--editor-visible-top', `${top}px`)
    }
    positionEditor()
    dialog?.showModal()
    positionEditor()
    const dialogObserver = new ResizeObserver(positionEditor)
    if (dialog) dialogObserver.observe(dialog)
    quantityInput.current?.focus({ preventScroll: true })
    viewport?.addEventListener('resize', positionEditor)
    viewport?.addEventListener('scroll', positionEditor)
    window.addEventListener('resize', positionEditor)
    return () => {
      viewport?.removeEventListener('resize', positionEditor)
      viewport?.removeEventListener('scroll', positionEditor)
      window.removeEventListener('resize', positionEditor)
      dialogObserver.disconnect()
      dialog?.close()
    }
  }, [editingPresentationId])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [barcodeOptions, setBarcodeOptions] = useState<SaleOption[] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const id = useId()
  const matches = barcodeOptions?.filter(option => isPresentationVisible(option.presentation.presentacion)) ?? filterSaleOptions(options, query, [])
  const visible = open && matches.length > 0
  const index = Math.max(0, Math.min(active, matches.length - 1))
  const selectedRows = rows.filter(row => row.selection !== null)
  useEffect(() => () => request.current?.abort(), [])

  function choose(option: SaleOption) {
    if (disabled) return
    if (option.product.id_surtido) {
      request.current?.abort(); setQuery(''); setOpen(false); setBarcodeOptions(null); setError(''); setPending(false)
      onConfigureSurtido(option); return
    }
    const existing = rows.find(row => row.selection?.presentation.id_producto_presentacion === option.presentation.id_producto_presentacion)
    setEditor({ option, quantity: existing?.selection?.quantity ?? '', discount: existing?.selection?.discount ?? '0.00' })
    setEditorDiscountOpen(false)
    request.current?.abort()
    setQuery(''); setOpen(false); setBarcodeOptions(null); setError(''); setPending(false)
  }

  // code: el leído con la cámara; sin él se busca lo escrito en el buscador.
  async function searchCode(code = query) {
    if (!code.trim() || disabled || pending) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(true); setError('')
    try {
      const product = await findBarcode(code, token, controller.signal)
      if (controller.signal.aborted) return
      const found = saleOptions([product]).filter(option => isPresentationVisible(option.presentation.presentacion))
      if (!found.length) throw new Error('Este producto no tiene presentaciones visibles.')
      if (found.length === 1) choose(found[0]!)
      else { setBarcodeOptions(found); setOpen(true); setActive(0) }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'No se pudo buscar el código.')
    } finally {
      if (request.current === controller) { setPending(false); request.current = null }
    }
  }

  const searchBox = (
    <div className="sales-cart-search">
      <label className="sr-only" htmlFor={id}>Buscar producto o código</label>
      <input ref={searchInput} data-mobile-cart-search id={id} type="search" placeholder="Buscar producto o código" autoComplete="off"
        value={query} disabled={disabled} role="combobox" aria-autocomplete="list" aria-expanded={visible}
        aria-controls={visible ? `${id}-matches` : undefined}
        aria-activedescendant={visible ? `${id}-option-${index}` : undefined}
        onChange={event => {
          request.current?.abort(); request.current = null; setPending(false)
          setQuery(event.target.value); setBarcodeOptions(null); setActive(0); setOpen(true); setError('')
        }}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setOpen(true)
            if (matches.length) setActive((index + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            if (visible) choose(matches[index]!)
            else void searchCode()
          }
        }} />
      {!disabled && <BarcodeScanButton className="sales-cart-scan" label="Agregar producto escaneando su código de barras" onCode={code => {
        request.current?.abort(); request.current = null; setPending(false)
        setQuery(code); setBarcodeOptions(null); setActive(0); setError('')
        void searchCode(code)
      }} />}
      {searchAction}
      {visible && <ul id={`${id}-matches`} className="sales-cart-matches" role="listbox" aria-label="Productos y presentaciones">
        {matches.map((option, i) => <li key={option.presentation.id_producto_presentacion} id={`${id}-option-${i}`}
          role="option" aria-selected={i === index} onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}>
          <strong>{option.label}</strong><span>{money(option.presentation.precio)}</span>
        </li>)}
      </ul>}
    </div>
  )

  // Ventana de cantidad: total de la línea para el botón y si el producto ya está en el carrito (solo pantalla).
  let editorTotal: number | null = null
  if (editor) {
    try { editorTotal = saleLineTotal({ product: editor.option.product, presentation: editor.option.presentation, quantity: editor.quantity, discount: editor.discount }) / 100 } catch { editorTotal = null }
  }
  const editorInCart = !!editor && rows.some(row => row.selection?.presentation.id_producto_presentacion === editor.option.presentation.id_producto_presentacion)
  function closeEditor() { setEditor(null); setError(''); searchInput.current?.focus() }
  function addFromEditor() {
    if (!editor) return
    try {
      saleLineTotal({ product: editor.option.product, presentation: editor.option.presentation, quantity: editor.quantity, discount: editor.discount })
      if (!onChoose(editor.option, editor.quantity, editor.discount)) { setError('No se pudo agregar el producto. Revisa las existencias y los importes.'); return }
      setEditor(null); setError(''); searchInput.current?.focus()
    } catch (failure) { setError((failure as Error).message); quantityInput.current?.focus() }
  }

  return <div className="sales-mobile-cart">
    {searchTarget ? createPortal(searchBox, searchTarget) : searchBox}
    {pending && <p role="status">Buscando código…</p>}
    {error && <p role="alert" className="sales-error">{error}</p>}
    {query.trim() && !matches.length && !pending && <Button variant="secondary" disabled={disabled} onClick={() => void searchCode()}>Buscar código</Button>}
    {editor && createPortal(<dialog ref={editorDialog} className="sales-page sales-cart-editor-dialog" aria-labelledby={`${id}-editor-title`}
      onCancel={event => { event.preventDefault(); closeEditor() }}>
      <fieldset className="sales-cart-product-editor" disabled={disabled} aria-labelledby={`${id}-editor-title`}>
      {/* Hoja inferior: barrita, nombre con × para cerrar, presentación · precio · existencia. */}
      <span className="sales-cart-editor-handle" aria-hidden="true" />
      <div className="sales-cart-editor-heading">
        <legend id={`${id}-editor-title`}>{editor.option.product.nombre}</legend>
        <button type="button" className="sales-cart-editor-close" aria-label="Cerrar sin agregar" title="Cerrar" onClick={closeEditor}><span aria-hidden="true">×</span></button>
      </div>
      <p>{editor.option.presentation.presentacion} · {money(editor.option.presentation.precio)} c/u · Existencia: {editor.option.product.stock} uds</p>
      <div className="sales-cart-editor-fields">
        <div className="sales-cart-editor-quantity">
          <span className="sales-cart-editor-label" id={`${id}-editor-quantity`}>Cantidad</span>
          <div className="sales-cart-quantity" role="group" aria-labelledby={`${id}-editor-quantity`}>
            <button className="stepper-btn" type="button" aria-label="Reducir cantidad" disabled={(Number(editor.quantity) || 0) <= 1}
              onClick={() => { setEditor({ ...editor, quantity: String(Math.max(1, (Number(editor.quantity) || 0) - 1)) }); setError('') }}>−</button>
            <input ref={quantityInput} type="number" inputMode="numeric" min="1" step="1" placeholder="0" aria-labelledby={`${id}-editor-quantity`}
              value={editor.quantity} onChange={event => { setEditor({ ...editor, quantity: event.target.value }); setError('') }}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  // Con el descuento abierto, Enter pasa a ese campo; si no, agrega al carrito.
                  const discountField = event.currentTarget.closest('fieldset')?.querySelector<HTMLInputElement>('[data-editor-discount]')
                  if (discountField) discountField.focus(); else addFromEditor()
                }
              }} />
            <button className="stepper-btn" type="button" aria-label="Aumentar cantidad"
              onClick={() => { setEditor({ ...editor, quantity: String((Number(editor.quantity) || 0) + 1) }); setError('') }}>+</button>
          </div>
        </div>
        {editorDiscountOpen ? <label className="sales-cart-editor-discount">Descuento (Q)
          <input data-editor-discount type="text" inputMode="decimal" placeholder="0.00" value={editor.discount} autoFocus
            onChange={event => { setEditor({ ...editor, discount: event.target.value }); setError('') }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addFromEditor() } }} />
        </label> : <button type="button" className={`sales-cart-discount-link${Number(editor.discount) > 0 ? ' has-discount' : ''}`}
          onClick={() => setEditorDiscountOpen(true)}>
          {Number(editor.discount) > 0 ? `Descuento ${money(Number(editor.discount))}` : 'Agregar descuento'}
        </button>}
      </div>
      {error && <p role="alert" className="sales-error">{error}</p>}
      <div className="sales-cart-editor-actions">
        <Button variant="primary" className="sales-cart-editor-add" onClick={addFromEditor}>
          <span>{editorInCart ? 'Actualizar carrito' : 'Agregar al carrito'}</span>{editorTotal !== null && <span>{money(editorTotal)}</span>}
        </Button>
      </div>
    </fieldset></dialog>, document.body)}
    <div className="sales-cart-title-row"><h3>Carrito ({selectedRows.length})</h3><Button variant="secondary" size="sm" className="sales-cart-catalog-button" disabled={disabled} onClick={onOpenCatalog}>Ver catálogo</Button></div>
    {!selectedRows.length && <p>Busca un producto para agregarlo.</p>}
    <ul className="sales-cart-items">
      {selectedRows.map(row => {
        const line = row.selection!
        let total: number | null = null
        let lineError = ''
        try { total = saleLineTotal(line) / 100 } catch (failure) { lineError = (failure as Error).message }
        const usedUnits = selectedRows.reduce((sum, item) => sum + (item.selection!.product.id_surtido
          ? item.selection!.componentes?.find(c => c.id_producto === line.product.id_producto)?.cantidad ?? 0
          : item.selection!.product.id_producto === line.product.id_producto ? (Number(item.selection!.quantity) || 0) * item.selection!.presentation.unidades_equivalentes : 0), 0)
        const remaining = Math.max(0, line.product.stock - usedUnits)
        return <li key={row.key} className="sales-cart-item">
          <div className="sales-cart-item-top">
            <div className="sales-cart-item-info">
              <SaleSurtidoBreakdown line={line}><strong className="sales-cart-item-name">{line.product.nombre}</strong></SaleSurtidoBreakdown>
              <small>{line.presentation.presentacion} · {money(line.presentation.precio)} c/u</small>
            </div>
            <button type="button" className="sales-cart-remove" disabled={disabled} aria-label={`Quitar ${line.product.nombre}`} onClick={() => onRemove(row.key)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg>
            </button>
          </div>
          <div className="sales-cart-item-actions">
            <div className="sales-cart-quantity">
              <button className="stepper-btn" type="button" disabled={disabled || Number(line.quantity) <= 1} aria-label={`Reducir cantidad de ${line.product.nombre}`} onClick={() => onQuantity(row.key, Number(line.quantity) - 1)}>−</button>
              <span aria-label="Cantidad">{line.quantity}</span>
              <button className="stepper-btn" type="button" disabled={disabled} aria-label={`Aumentar cantidad de ${line.product.nombre}`} onClick={() => onQuantity(row.key, Number(line.quantity) + 1)}>+</button>
            </div>
            <div className="sales-cart-item-amounts">
              <strong className="sales-cart-item-total">{total === null ? 'Revisar' : money(total)}</strong>
              {/* Descuento como texto ("Agregar descuento" / "Descuento Q 5.00"); al tocarlo aparece el mismo campo de siempre. */}
              {discountEditing === row.key || lineError ? <label className="sales-cart-discount">Descuento (Q)
                <input type="text" inputMode="decimal" value={line.discount ?? '0.00'} placeholder="0.00" autoFocus={discountEditing === row.key}
                  disabled={disabled} aria-label={`Descuento en quetzales de ${line.product.nombre}`}
                  aria-invalid={!!lineError} aria-describedby={lineError ? `${id}-discount-${row.key}` : undefined}
                  onChange={event => onDiscount(row.key, event.target.value)}
                  onBlur={() => setDiscountEditing(current => current === row.key ? null : current)}
                  onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} />
              </label> : <button type="button" className={`sales-cart-discount-link${Number(line.discount) > 0 ? ' has-discount' : ''}`} disabled={disabled}
                aria-label={Number(line.discount) > 0 ? `Cambiar descuento de ${line.product.nombre}` : `Agregar descuento a ${line.product.nombre}`}
                onClick={() => setDiscountEditing(row.key)}>
                {Number(line.discount) > 0 ? `Descuento ${money(Number(line.discount))}` : 'Agregar descuento'}
              </button>}
            </div>
          </div>
          {lineError && <small id={`${id}-discount-${row.key}`} className="sale-discount-error" role="alert">{lineError}</small>}
          {!line.product.id_surtido && remaining <= line.presentation.unidades_equivalentes * 3 && <small className="sales-cart-stock">Quedan {remaining} uds</small>}
        </li>
      })}
    </ul>
  </div>
}
