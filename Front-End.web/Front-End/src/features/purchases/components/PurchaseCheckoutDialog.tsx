import { createPortal } from 'react-dom'
import { useEffect, useId, useRef, useState } from 'react'
import { amountCents } from '../utils/purchaseValidation'
import './PurchaseCheckoutDialog.css'
import { Button } from '../../../shared/ui/Button'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function PurchaseCheckoutDialog({ total, paid, onPaid, saving, uncertain, error, onRegister, onClose }: {
  total: number; paid: string; onPaid: (value: string) => void; saving: boolean; uncertain: boolean; error: string
  onRegister: (event: React.FormEvent<HTMLFormElement>) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [attempted, setAttempted] = useState(false)
  const id = useId()
  const cents = amountCents(paid)
  const paymentError = !uncertain && (cents === null ? 'Ingresa un pago válido con hasta dos decimales.' : cents > total ? 'El pago inicial no puede superar el total de la compra.' : '')
  useEffect(() => {
    const panel = dialog.current
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    const viewport = window.visualViewport
    const position = () => {
      panel?.style.setProperty('--purchase-checkout-height', `${Math.max(1, (viewport?.height ?? window.innerHeight) - 24)}px`)
      panel?.style.setProperty('--purchase-checkout-top', `${(viewport?.offsetTop ?? 0) + 12}px`)
    }
    position(); panel?.showModal(); input.current?.focus({ preventScroll: true }); input.current?.select(); document.body.style.overflow = 'hidden'
    viewport?.addEventListener('resize', position); viewport?.addEventListener('scroll', position)
    return () => { panel?.close(); document.body.style.overflow = overflow; viewport?.removeEventListener('resize', position); viewport?.removeEventListener('scroll', position); if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [])
  return createPortal(<dialog ref={dialog} className="purchase-checkout-dialog" aria-labelledby={id} onCancel={e => { e.preventDefault(); if (!saving) onClose() }}>
    <form noValidate aria-busy={saving} onSubmit={e => {
      e.preventDefault(); e.stopPropagation()
      if (saving) return
      setAttempted(true)
      if (paymentError) { input.current?.focus(); return }
      onRegister(e)
    }}>
      <header><h2 id={id}>Pagar compra</h2><button className="icon-btn" type="button" aria-label="Cerrar pago de compra" disabled={saving} onClick={onClose}>×</button></header>
      <p className="purchase-checkout-total">Total <strong>{money.format(total / 100)}</strong></p>
      <label>Pago inicial (Q)<input ref={input} inputMode="decimal" value={paid} disabled={saving || uncertain} aria-invalid={attempted && !!paymentError} aria-describedby={attempted && paymentError ? `${id}-error` : undefined} onChange={e => onPaid(e.target.value)} maxLength={12} placeholder="0.00" />
        {attempted && paymentError && <span className="purchase-checkout-error" id={`${id}-error`} role="alert">{paymentError}</span>}</label>
      <p>Saldo pendiente <strong>{cents === null ? '—' : money.format(Math.max(0, total - cents) / 100)}</strong></p>
      {error && <p role="alert" className="purchase-checkout-error">{error}</p>}
      <footer><Button variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button><Button variant="primary" type="submit" disabled={saving}>{saving ? 'Registrando…' : uncertain ? 'Reintentar la misma compra' : 'Registrar compra'}</Button></footer>
    </form>
  </dialog>, document.body)
}
