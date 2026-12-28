import { SaleEditDialog } from '../components/SaleEditDialog'
import { loadSaleEdit } from '../api/saleEditApi'
import { salePaymentIssues } from '../utils/salePaymentValidation'
import { MobileAbonoDialog } from '../../../shared/ui/MobileAbonoDialog'
import { TicketPosDialog } from '../components/TicketPosDialog'
import { SalePaymentsHistory } from '../components/SalePaymentsHistory'
import './SalePaymentsMobile.css'
import { SaleDetailSurtido } from '../components/SaleDetailSurtido'
import { createPortal } from 'react-dom'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CertifySalePanel } from '../components/CertifySalePanel'
import { WhatsAppIcon, WhatsAppReceiptDialog } from '../components/WhatsAppReceipt'
import type { FormEvent } from 'react'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { loadSaleDetails, paySale } from '../api/salesApi'
import { createOperationId } from '../utils/operationId'
import { loadFel } from '../api/felApi'
import type { FelDocument } from '../api/felApi'
import type { SaleDetail, SaleHistory } from '../api/salesApi'
import { Button } from '../../../shared/ui/Button'
import { FEL_HABILITADO } from '../../../shared/config/features'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function SalePaymentForm({ sale, onClose, onPaid, onSaving }: { sale: SaleHistory; onClose: () => void; onPaid: () => void; onSaving: (value: boolean) => void }) {
  const { session, logout } = useAuth()
  const token = session?.token
  const dialog = useRef<HTMLDialogElement>(null)
  const paymentDialog = useRef<HTMLDialogElement>(null)
  const certificationDialog = useRef<HTMLDialogElement>(null)
  const paymentButton = useRef<HTMLButtonElement>(null)
  const paymentHeading = useRef<HTMLHeadingElement>(null)
  const paymentAmount = useRef<HTMLInputElement>(null)
  const paymentNote = useRef<HTMLInputElement>(null)
  const [mobilePaymentOpen, setMobilePaymentOpen] = useState(false)
  const [paymentShareTarget, setPaymentShareTarget] = useState<HTMLSpanElement | null>(null)
  const [hasPayments, setHasPayments] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [canEdit, setCanEdit] = useState(false)
  const [editBusy, setEditBusy] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [certificationOpen, setCertificationOpen] = useState(false)
  const [certifying, setCertifying] = useState(false)
  const [desktopView, setDesktopView] = useState(() => window.matchMedia('(min-width: 801px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 801px)')
    const update = () => { if (!certifying) setDesktopView(media.matches) }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [certifying])
  const [felDocument, setFelDocument] = useState<FelDocument | null | undefined>(undefined)
  const [felLoading, setFelLoading] = useState(true)
  const certificationBusy = useCallback((value: boolean) => { setCertifying(value); onSaving(value) }, [onSaving])
  const certificationUnauthorized = useCallback(() => logout('La sesión ya no es válida.'), [logout])
  const heading = useRef<HTMLHeadingElement>(null)
  const paymentStorageKey = 'sale-payment-' + session?.user.id + '-' + sale.id_ventas
  const [pending] = useState<{ id: string; amount: number; note: string } | null>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(paymentStorageKey) || 'null')
      return saved && typeof saved.id === 'string' && /^[0-9a-f-]{36}$/i.test(saved.id) &&
        typeof saved.amount === 'number' && Number.isFinite(saved.amount) && saved.amount > 0 && typeof saved.note === 'string' ? saved : null
    } catch { return null }
  })
  const pendingPayment = useRef(pending)
  const busy = useRef(false)
  const alive = useRef(true)
  const [details, setDetails] = useState<SaleDetail[]>([])
  const [loading, setLoading] = useState(true)
  const [detailError, setDetailError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!token) return
    const abort = new AbortController()
    setCanEdit(false)
    void loadSaleEdit(sale.id_ventas, token, abort.signal).then(result => { if (!abort.signal.aborted) setCanEdit(result.puedeEditar) })
      .catch(() => { /* La edición solo se ofrece con autorización confirmada por la API. */ })
    return () => abort.abort()
  }, [sale.id_ventas, token, felDocument, revision])
  const [amount, setAmount] = useState(pending ? String(pending.amount) : '')
  const [note, setNote] = useState(pending?.note ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [paymentAttempted, setPaymentAttempted] = useState(false)
  // Teléfono: solo muestra cuánto quedaría con el monto escrito; la validación y el registro no cambian.
  const typedCents = /^\d+(?:[.,]\d{1,2})?$/.test(amount.trim()) ? Math.round(Number(amount.trim().replace(',', '.')) * 100) : 0
  const balanceCents = Math.round(sale.saldo_pendiente * 100)
  const remainingText = typedCents > 0 && typedCents <= balanceCents ? (typedCents === balanceCents ? 'Queda pagada' : `Quedará: ${money.format((balanceCents - typedCents) / 100)}`) : ''
  const paymentIssues = paymentAttempted && !pendingPayment.current ? salePaymentIssues(amount, note, sale.saldo_pendiente) : {}
  const [uncertain, setUncertain] = useState(!!pending)
  useEffect(() => {
    alive.current = true
    const panel = dialog.current
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement
    panel?.showModal()
    document.body.style.overflow = 'hidden'
    heading.current?.focus()
    return () => {
      alive.current = false
      panel?.close()
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [])
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    setLoading(true); setDetailError('')
    void loadSaleDetails(sale.id_ventas, token, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetails(result)
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setDetailError(failure instanceof Error ? failure.message : 'No se pudo cargar el detalle.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [sale.id_ventas, token, logout, revision])

  useEffect(() => {
    if (!paymentOpen) return
    setMobilePaymentOpen(false)
    const panel = paymentDialog.current
    panel?.showModal(); if (sale.saldo_pendiente > 0) paymentAmount.current?.focus(); else paymentHeading.current?.focus()
    return () => { panel?.close(); paymentButton.current?.focus() }
  }, [paymentOpen, sale.saldo_pendiente])

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    setFelLoading(true); setFelDocument(undefined)
    void loadFel(sale.id_ventas, token, controller.signal).then(document => {
      if (!controller.signal.aborted) setFelDocument(document)
    }).catch(failure => {
      if (!controller.signal.aborted && failure instanceof ApiError && failure.status === 401) certificationUnauthorized()
      // Estado desconocido: ofrecer consulta, nunca asumir que debe volver a certificarse.
    }).finally(() => { if (!controller.signal.aborted) setFelLoading(false) })
    return () => controller.abort()
  }, [sale.id_ventas, token, certificationUnauthorized])

  useEffect(() => {
    if (!certificationOpen) return
    const panel = certificationDialog.current
    const previousFocus = document.activeElement
    panel?.showModal()
    return () => {
      panel?.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [certificationOpen])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || busy.current) return
    setError('')
    const input = amount.trim().replace(',', '.')
    const value = pendingPayment.current?.amount ?? Number(input)
    if (!pendingPayment.current) {
      const issues = salePaymentIssues(amount, note, sale.saldo_pendiente)
      setPaymentAttempted(true)
      if (issues.amount || issues.note) {
        requestAnimationFrame(() => {
          const field = issues.amount ? paymentAmount.current : paymentNote.current
          field?.focus({ preventScroll: true }); field?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        })
        return
      }
    }
    try {
      pendingPayment.current ??= { id: createOperationId(), amount: value, note: note.trim() }
      sessionStorage.setItem(paymentStorageKey, JSON.stringify(pendingPayment.current))
    }
    catch { setError("No se pudo preparar o conservar el abono. Verifica el almacenamiento del navegador antes de abonar."); return }
    busy.current = true; setSaving(true); onSaving(true)
    try {
      await paySale(sale.id_ventas, pendingPayment.current.amount, pendingPayment.current.note, token, pendingPayment.current.id)
      sessionStorage.removeItem(paymentStorageKey); pendingPayment.current = null; setUncertain(false)
      if (alive.current) onPaid()
    } catch (failure) {
      if (!alive.current) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else {
        const ambiguous = !(failure instanceof ApiError) || failure.status === 0 || failure.status === 200 || failure.status >= 500
        if (!ambiguous && !(failure instanceof ApiError && failure.status === 409)) { sessionStorage.removeItem(paymentStorageKey); pendingPayment.current = null }
        setUncertain(ambiguous || (failure instanceof ApiError && failure.status === 409))
        setError(ambiguous ? 'No se pudo confirmar el abono. Reintenta la misma operación: no se registrará un segundo pago.' : failure instanceof Error ? failure.message : 'No se pudo registrar el abono.')
      }
    } finally { busy.current = false; onSaving(false); if (alive.current) setSaving(false) }
  }
  // Sin certificación por ahora (FEL_HABILITADO): no se muestra "Certificar" ni "Ver factura".
  const invoiceAction = !FEL_HABILITADO ? null : felDocument?.estado === 'CERTIFICADA' && felDocument.pdf ?
    <a className="fel-secondary-button" href={felDocument.pdf} target="_blank" rel="noopener noreferrer">Ver factura</a> :
    <Button variant="secondary" className="fel-secondary-button" disabled={saving || certifying || felLoading} aria-haspopup="dialog" aria-expanded={certificationOpen} onClick={() => setCertificationOpen(true)}>
      Certificar
    </Button>
  const certificationPanel = <CertifySalePanel saleId={sale.id_ventas} token={token ?? ''} active={true}
    onToggle={() => setCertificationOpen(false)} disabled={saving} onBusy={certificationBusy} onUnauthorized={certificationUnauthorized} onDocumentChange={setFelDocument} />
  return createPortal(<><dialog ref={dialog} className={`sales-page sale-list-page sale-payment-dialog sale-view-dialog${desktopView ? ' sale-detail-desktop-dialog' : ''}`} aria-labelledby="sale-payment-title"
    onCancel={event => { event.preventDefault(); if (!busy.current && !certifying && !editBusy) onClose() }}>
    <section className="sales-card sale-payment">
      <header className="sale-detail-header">
        {!desktopView && <span className="sale-detail-handle" aria-hidden="true" />}
        <div className="sale-detail-title-row">
          <h2 id="sale-payment-title" ref={heading} tabIndex={-1}>{desktopView ? <>Venta #{sale.id_ventas} <span className={sale.saldo_pendiente === 0 ? 'sale-list-status is-paid' : 'sale-list-status'}>{sale.saldo_pendiente === 0 ? '✓ Pagada' : sale.estado}</span></> : sale.cliente}</h2>
          {canEdit && <button type="button" className="sale-detail-edit" disabled={saving || certifying || editBusy} onClick={() => setEditing(true)} aria-haspopup="dialog" aria-label="Editar venta" title="Editar venta"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6L16 3ZM14 5l5 5" /></svg></button>}
          {/* Teléfono: compartir por WhatsApp como ícono, a la par de la ×. */}
          {!desktopView && <button type="button" className="sale-mobile-detail-share-icon" disabled={saving || certifying} onClick={() => setSharing(true)} aria-haspopup="dialog" aria-label="Compartir comprobante por WhatsApp" title="Compartir por WhatsApp"><WhatsAppIcon /></button>}
          <button type="button" className="sale-detail-close icon-btn" disabled={saving || certifying || editBusy} onClick={onClose} aria-label="Cerrar detalle de venta" title="Cerrar">×</button>
        </div>
        <p className="sale-detail-metadata">
          {desktopView && <span>Cliente: <strong>{sale.cliente}</strong></span>}
          {desktopView ? <><span>Atendió: <strong>{sale.usuario}</strong></span>
          <span>{Number.isNaN(Date.parse(sale.fecha_venta)) ? 'Fecha no disponible' : new Intl.DateTimeFormat('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(sale.fecha_venta)) + ' · ' + new Intl.DateTimeFormat('es-GT', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(sale.fecha_venta))}</span>
          </> : <span className="sale-mobile-detail-meta"><strong>Venta #{sale.id_ventas}</strong> • {Number.isNaN(Date.parse(sale.fecha_venta)) ? 'Fecha no disponible' : new Intl.DateTimeFormat('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(sale.fecha_venta)) + ' ' + new Intl.DateTimeFormat('es-GT', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(sale.fecha_venta))} • {sale.usuario}</span>}
        </p>
        {/* Teléfono: total en grande con Pagada o Saldo, como en las tarjetas de la lista. */}
        {!desktopView && <div className="sale-mobile-detail-total">
          <p><span>{sale.saldo_pendiente === 0 ? 'Total cobrado' : 'Total'}</span><strong>{money.format(sale.total)}</strong></p>
          {sale.saldo_pendiente === 0 ? <span className="sale-mobile-detail-paid"><span aria-hidden="true">✓ </span>Pagada</span> : <span className="sale-mobile-detail-balance">Saldo {money.format(sale.saldo_pendiente)}</span>}
        </div>}
      </header>
      <div className={`sale-detail-layout${desktopView && felDocument?.estado === 'CERTIFICADA' && !certifying ? ' is-certified' : ''}`}>
        <div className="sale-detail-main">
          {desktopView && <div className="sale-detail-products-heading"><h3 className="sale-detail-products-title">Productos</h3><Button variant="secondary" ref={paymentButton} className="fel-secondary-button" disabled={saving || certifying} onClick={() => setPaymentOpen(true)} aria-haspopup="dialog">Pagos</Button></div>}
          {!desktopView && !loading && !detailError && details.length > 0 && <p className="sale-mobile-detail-products-heading"><span>Productos</span><span>{details.reduce((sum, detail) => sum + detail.cantidad, 0)} {details.reduce((sum, detail) => sum + detail.cantidad, 0) === 1 ? 'unidad' : 'unidades'}</span></p>}
          {loading ? <p role="status">Cargando detalle…</p> : detailError ? <div role="alert"><p>{detailError}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar detalle</Button></div> :
            <div className="sales-table-scroll sale-detail-products"><table><caption className="sr-only">Productos de la venta</caption>
              <thead><tr><th scope="col">{desktopView ? 'Producto' : 'Presentación y producto'}</th><th scope="col">{desktopView ? 'Cant.' : 'Cantidad'}</th><th scope="col">Precio</th><th scope="col">{desktopView ? 'Desc.' : 'Descuento'}</th><th scope="col">Subtotal</th></tr></thead>
              <tbody>{details.map((detail, index) => <tr key={index}>
                <td data-label="Presentación y producto">{!desktopView && detail.id_surtido ? <SaleDetailSurtido detail={detail} /> : <>
                  {desktopView ? <><strong>{detail.nombre_producto}</strong><small className="sale-detail-presentation">{detail.descripcion_resentacion}</small></> : <><span className="sale-mobile-line-name">{detail.nombre_producto}</span><small className="sale-mobile-line-sub">{money.format(detail.precio)} × {detail.descripcion_resentacion}{detail.descuento > 0 && <span className="sale-mobile-line-discount"> · Desc. {money.format(detail.descuento)}</span>}</small></>}
                  {detail.componentes?.map(c => <small key={c.id_producto} className="sale-detail-presentation">{c.nombre}: {c.cantidad} unidades</small>)}
                </>}</td>
                <td data-label="Cantidad">{detail.cantidad}</td><td data-label="Precio unitario">{money.format(detail.precio)}</td><td data-label="Descuento" className={detail.descuento === 0 ? 'is-zero' : undefined}>{money.format(detail.descuento)}</td><td data-label="Importe">{money.format((Math.round(detail.precio * 100) * detail.cantidad - Math.round(detail.descuento * 100)) / 100)}</td>
              </tr>)}</tbody>
            </table></div>}

          <dl className="sale-receipt-totals">
            <div><dt>Subtotal</dt><dd>{money.format(sale.subtotal)}</dd></div>
            <div className={(sale.descuento ?? 0) === 0 ? 'sale-receipt-no-discount' : undefined}><dt>Descuento</dt><dd>− {money.format(sale.descuento ?? 0)}</dd></div>
            <div className="sale-receipt-grand-total"><dt>Total</dt><dd>{money.format(sale.total)}</dd></div>
            <div className={sale.saldo_pendiente === 0 ? 'sale-detail-settled sale-receipt-balance' : 'sale-receipt-balance'}><dt>Saldo pendiente</dt><dd>{money.format(sale.saldo_pendiente)}</dd></div>
            {!desktopView && session?.user.role === 'ADMINISTRADOR' && <div className="sale-receipt-profit"><dt>Ganancia</dt><dd>{sale.ganancia_total === undefined ? 'No disponible' : money.format(sale.ganancia_total)}</dd></div>}
          </dl>
          {desktopView && session?.user.role === 'ADMINISTRADOR' && <div className="sale-detail-profit-card"><div><strong>Ganancia</strong></div><strong>{sale.ganancia_total === undefined ? 'No disponible' : money.format(sale.ganancia_total)}</strong></div>}
        </div>

      </div>
      {/* Teléfono: dos botones juntos abajo; Abonar (con saldo) o Pagos (pagada), e Imprimir. */}
      {!desktopView && <footer className="sale-mobile-detail-actions">
        <div className="sale-mobile-detail-secondary">
          {sale.saldo_pendiente > 0
            ? <Button variant="primary" ref={paymentButton} className="sale-mobile-detail-pay" disabled={saving || certifying} onClick={() => setPaymentOpen(true)} aria-haspopup="dialog">Abonar</Button>
            : <button type="button" ref={paymentButton} className="sale-mobile-detail-payments" disabled={saving || certifying} onClick={() => setPaymentOpen(true)} aria-haspopup="dialog"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M2.5 10h19" /></svg>Pagos</button>}
          <button type="button" className="sale-mobile-detail-print" disabled={saving || certifying} onClick={() => setPrinting(true)} aria-haspopup="dialog"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6zM18 12h.01"/></svg>Imprimir</button>
        </div>
        {invoiceAction}
      </footer>}
      {desktopView && <footer className="sale-detail-actions">
        <Button variant="secondary" className="fel-secondary-button" disabled={saving || certifying} onClick={() => setPrinting(true)} aria-haspopup="dialog">Imprimir</Button>
        <button type="button" className="wa-send-button" disabled={saving || certifying} onClick={() => setSharing(true)} aria-haspopup="dialog"><WhatsAppIcon />Compartir</button>
        {invoiceAction}

      </footer>}

    </section>
  </dialog>
  {editing && <SaleEditDialog saleId={sale.id_ventas} onClose={() => setEditing(false)} onSaved={onClose} onBusy={value => { setEditBusy(value); onSaving(value) }} />}
  {certificationOpen && <dialog ref={certificationDialog} className="wa-receipt-dialog sale-certification-dialog" aria-labelledby="sale-certification-title"
    onCancel={event => { event.preventDefault(); if (!certifying) setCertificationOpen(false) }}>
    <header className="sale-certification-dialog-header"><h2 id="sale-certification-title">Factura · Venta #{sale.id_ventas}</h2>
      <button className="icon-btn" type="button" disabled={certifying} aria-label="Cerrar certificación" onClick={() => setCertificationOpen(false)}>×</button>
    </header>
    {certificationPanel}
  </dialog>}
  {printing && <TicketPosDialog saleId={sale.id_ventas} token={token ?? ''} onClose={() => setPrinting(false)} onUnauthorized={certificationUnauthorized} />}
  {sharing && <WhatsAppReceiptDialog saleId={sale.id_ventas} mode="historial" showCertification={false} onClose={() => setSharing(false)} />}
  {paymentOpen && <dialog ref={paymentDialog} className="sales-page sale-list-page sale-payment-dialog sale-abono-dialog"
    aria-labelledby="sale-abono-title" onCancel={event => { event.preventDefault(); if (!busy.current) setPaymentOpen(false) }}>
    <section className="sales-card sale-payment">
      {/* Teléfono: hoja inferior con «Pagos» y el cliente debajo; el saldo va en la tarjeta de resumen. La PC no cambia. */}
      {!desktopView && <span className="sale-detail-handle" aria-hidden="true" />}
      <div className="sale-detail-title-row"><h2 id="sale-abono-title" ref={paymentHeading} tabIndex={-1}>{desktopView ? <><span className="sale-abono-title-prefix">{sale.saldo_pendiente > 0 ? 'Abonar' : 'Pagos'} · </span>{sale.cliente}</> : <>Pagos<span className="sale-abono-mobile-client">{sale.cliente}</span></>}</h2>
        {!desktopView && <span className="sale-payments-header-share" ref={setPaymentShareTarget} />}
        <button type="button" className="sale-detail-close icon-btn" disabled={saving} onClick={() => setPaymentOpen(false)} aria-label="Cerrar pagos">×</button>
      </div>
      {desktopView && <p>Saldo pendiente: <strong>{money.format(sale.saldo_pendiente)}</strong></p>}
    <SalePaymentsHistory saleId={sale.id_ventas} onHasPaymentsChange={setHasPayments} mobileShareTarget={!desktopView ? paymentShareTarget : null}
      mobileSummary={{ total: sale.total, pagado: Math.max(0, Math.round((sale.total - sale.saldo_pendiente) * 100) / 100), saldo: sale.saldo_pendiente }}
      mobileAction={(sale.saldo_pendiente > 0 || uncertain) && <Button variant="primary" className="payment-mobile-register" disabled={saving || (!uncertain && (loading || !!detailError))} onClick={() => setMobilePaymentOpen(true)}>Registrar abono</Button>} />
    {(sale.saldo_pendiente > 0 || uncertain) && <MobileAbonoDialog active={mobilePaymentOpen} title={sale.cliente} busy={saving} className="sales-page sale-list-page sale-abono-overlay" onClose={() => { if (!busy.current) setMobilePaymentOpen(false) }}><form noValidate id={`sale-abono-form-${sale.id_ventas}`} className={`sale-abono-form${hasPayments ? ' payment-form-has-history' : ''}${mobilePaymentOpen ? ' is-mobile-payment-open' : ''}`} onSubmit={submit}>
      <fieldset className="sales-fields" disabled={saving || uncertain || loading || !!detailError}>
        <legend className="sale-abono-form-legend">Registrar abono en efectivo</legend><div className="sale-abono-mobile-form-heading"><strong>Registrar abono</strong><span className="sale-abono-mobile-balance">Saldo: <strong>{money.format(sale.saldo_pendiente)}</strong></span></div><div className="sale-payment-fields">
          <label>Monto (Q)<input ref={paymentAmount} inputMode="decimal" value={amount} aria-invalid={!!paymentIssues.amount} aria-describedby={paymentIssues.amount ? `sale-abono-amount-error-${sale.id_ventas}` : undefined} onChange={event => setAmount(event.target.value)} required maxLength={12} placeholder="0.00" />{paymentIssues.amount && <span className="sale-payment-field-error" id={`sale-abono-amount-error-${sale.id_ventas}`} role="alert">{paymentIssues.amount}</span>}</label>
          {!desktopView && <div className="sale-abono-mobile-helpers">
            <button type="button" className="sale-abono-fill" onClick={() => setAmount(sale.saldo_pendiente.toFixed(2))}>Pagar todo ({money.format(sale.saldo_pendiente)})</button>
            {remainingText && <p className="sale-abono-remaining" aria-live="polite">{remainingText}</p>}
          </div>}
          <label>Observación<input ref={paymentNote} value={note} aria-invalid={!!paymentIssues.note} aria-describedby={paymentIssues.note ? `sale-abono-note-error-${sale.id_ventas}` : undefined} onChange={event => setNote(event.target.value)} maxLength={100} />{paymentIssues.note && <span className="sale-payment-field-error" id={`sale-abono-note-error-${sale.id_ventas}`} role="alert">{paymentIssues.note}</span>}</label>
        </div><Button variant="primary" className="payment-inline-submit" type="submit">{saving ? 'Registrando abono…' : 'Registrar abono'}</Button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {uncertain && <Button variant="primary" className="payment-inline-submit" type="submit" disabled={saving}>{saving ? "Consultando abono…" : "Reintentar el mismo abono"}</Button>}
    </form></MobileAbonoDialog>}
    </section>
  </dialog>}
  </>, document.body)
}
