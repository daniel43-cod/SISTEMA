import { DesktopCashOverview } from './DesktopCashOverview'
import { createPortal } from 'react-dom'
﻿import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../../auth'
import { Input } from '../../../shared/ui/Input'
import { Button } from '../../../shared/ui/Button'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { ApiError } from '../../../shared/api/ApiError'
import { loadCash, loadCashSummary, openCash, closeCash, parseOpeningAmount } from '../api/cashApi'
import type { AvailableCash, CashSession, CashClosing, CashSummary } from '../api/cashApi'
import './CashPage.css'
import { MobileCashOverview } from './MobileCashOverview'

export function CashPage({ onOpenChange, headerTarget, onAddExpense }: { onOpenChange?: (open: boolean | null) => void; headerTarget?: HTMLDivElement | null; onAddExpense?: () => void }) {
  const { session } = useAuth()
  const [current, setCurrent] = useState<CashSession | null>(null)
  const [summary, setSummary] = useState<CashSummary | null>(null)
  const [summaryError, setSummaryError] = useState('')
  const [closing, setClosing] = useState(false)
  const [counted, setCounted] = useState('')
  const [closingNote, setClosingNote] = useState('')
  const [review, setReview] = useState<{ id: number; amount: number; note: string } | null>(null)
  const [result, setResult] = useState<CashClosing | null>(null)
  const money = (value: number) => new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(value)
  const [available, setAvailable] = useState<AvailableCash[]>([])
  const [selected, setSelected] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [saving, setSaving] = useState(false)
  const [version, setVersion] = useState(0)
  const closingDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!closing || phase !== 'ready' || !current) return
    const dialog = closingDialog.current
    const previousFocus = document.activeElement
    const overflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog?.close()
      document.body.style.overflow = overflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [closing, phase, current])
  const busy = useRef(false)
  const token = session?.token
  const isAdmin = session?.user.role === 'ADMINISTRADOR'

  useEffect(() => {
    if (!token || !isAdmin) return
    const controller = new AbortController()
    loadCash(token, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setClosing(false)
      setReview(null)
      setCurrent(data.current)
      setAvailable(data.available)
      setSelected(value => data.available.some(item => String(item.idCaja) === value) ? value :
        data.available.length === 1 ? String(data.available[0].idCaja) : '')
      setPhase('ready')
    }).catch(cause => {
      if (controller.signal.aborted) return
      setError(cause instanceof ApiError ? cause.message : 'No se pudo consultar la caja.')
      setPhase('error')
    })
    return () => controller.abort()
  }, [token, isAdmin, version])

  useEffect(() => {
    onOpenChange?.(phase === 'ready' ? current !== null : null)
  }, [current, phase, onOpenChange])

  const currentId = current?.id_sesion_caja
  useEffect(() => {
    if (!token || !isAdmin || !currentId || phase !== 'ready') return
    const controller = new AbortController()
    // La consulta es independiente: un fallo del resumen no modifica el estado real de la caja.
    loadCashSummary(token, currentId, controller.signal).then(data => {
      if (!controller.signal.aborted) { setSummary(data); setSummaryError('') }
    }).catch(cause => {
      if (!controller.signal.aborted) setSummaryError(cause instanceof ApiError ? cause.message : 'No se pudieron consultar los movimientos.')
    })
    return () => controller.abort()
  }, [token, isAdmin, currentId, phase, version])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !isAdmin || busy.current || phase !== 'ready' || current) return
    const parsedAmount = parseOpeningAmount(amount)
    const id = Number(selected)
    setError('')
    setNotice('')
    if (!available.some(item => item.idCaja === id)) { setError('Selecciona una caja.'); return }
    if (parsedAmount === null) { setError('Ingresa un monto de 0 a 99,999,999.99, con hasta dos decimales.'); return }
    if (note.length > 100) { setError('La observación admite hasta 100 caracteres.'); return }
    busy.current = true
    setSaving(true)
    try {
      await openCash(token, id, parsedAmount, note)
      setResult(null)
      setNotice('Caja abierta correctamente.')
      setAmount('')
      setNote('')
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409
        ? 'El estado de la caja cambió. Revisa la información actualizada.'
        : cause instanceof ApiError ? cause.message : 'No se pudo abrir la caja.')
    } finally {
      // Siempre consulta el estado real: un timeout no prueba que la apertura haya fallado.
      setSummary(null); setSummaryError(''); setPhase('loading')
      setVersion(value => value + 1)
      busy.current = false
      setSaving(false)
    }
  }

  function reviewClosing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!current || saving || busy.current || phase !== 'ready') return
    setError('')
    const parsed = parseOpeningAmount(counted)
    if (parsed === null) { setError('Ingresa el efectivo contado, con hasta dos decimales.'); return }
    if (closingNote.length > 100) { setError('La observación admite hasta 100 caracteres.'); return }
    setReview({ id: current.id_sesion_caja, amount: parsed, note: closingNote })
  }

  async function confirmClosing() {
    if (!token || !isAdmin || !current || !review || busy.current || phase !== 'ready') return
    if (review.id !== current.id_sesion_caja) { setReview(null); setError('El turno cambió. Actualiza la caja.'); return }
    busy.current = true
    setSaving(true)
    setError('')
    setNotice('')
    setResult(null)
    try {
      const closed = await closeCash(token, review.id, review.amount, review.note)
      setResult(closed)
      setNotice('Caja cerrada correctamente.')
      setCounted('')
      setClosingNote('')
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409
        ? 'Otra operación cambió la caja. Revisa el estado actualizado antes de continuar.'
        : cause instanceof ApiError ? cause.message : 'No se pudo cerrar la caja.')
    } finally {
      // No se reintenta automaticamente: el servidor podria haber confirmado el cierre.
      setReview(null)
      setClosing(false)
      setSummary(null); setSummaryError(''); setPhase('loading')
      setVersion(value => value + 1)
      busy.current = false
      setSaving(false)
    }
  }

  if (!isAdmin) return <p>No tienes permiso para administrar la caja.</p>
  return <section className={current && phase === "ready" ? "cash-panel cash-panel-active" : "cash-panel"} aria-label="Caja" aria-busy={phase === 'loading' || saving}>
    {headerTarget && createPortal(<div className="cash-mobile-header">
      <h2>Caja</h2><span className={current && phase === 'ready' ? 'cash-mobile-state is-open' : 'cash-mobile-state'}>{phase === 'loading' ? 'Consultando' : phase === 'error' ? 'Sin confirmar' : current ? '● Abierta' : 'Cerrada'}</span>
      <RefreshButton label="Actualizar estado de caja" loading={saving || phase === 'loading'} onClick={() => { setError(''); setSummary(null); setSummaryError(''); setPhase('loading'); setVersion(value => value + 1) }} />
    </div>, headerTarget)}
    <header className="cash-session-header">
    <div className="cash-heading">
      {current && phase === 'ready' && <h3 id="cash-movements-title">Movimientos del turno</h3>}

      {current && phase === 'ready' && !closing && <Button variant="danger" className="cash-close-button" onClick={() => { setClosing(true); setReview(null); setError(''); setNotice('') }}>Cerrar caja</Button>}
      <RefreshButton label="Actualizar estado de caja" loading={saving || phase === 'loading'} onClick={() => { setError(''); setSummary(null); setSummaryError(''); setPhase('loading'); setVersion(value => value + 1) }} />
    </div>
    {current && phase === 'ready' && (
headerTarget ? createPortal(
        <dl className="cash-summary cash-opening-summary">
          <div><dt>Monto inicial</dt><dd>{new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(current.monto_inicial)}</dd></div>
          <div><dt>Abierta por</dt><dd>{current.usuario_apertura}</dd></div>
          <div><dt>Fecha de apertura</dt><dd>{new Date(current.fecha_apertura).toLocaleString('es-GT')}</dd></div>
        </dl>, headerTarget) : (
        <dl className="cash-summary cash-opening-summary">
          <div><dt>Monto inicial</dt><dd>{new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(current.monto_inicial)}</dd></div>
          <div><dt>Abierta por</dt><dd>{current.usuario_apertura}</dd></div>
          <div><dt>Fecha de apertura</dt><dd>{new Date(current.fecha_apertura).toLocaleString('es-GT')}</dd></div>
        </dl>
)
    )}
    </header>
    {notice && <p className="cash-notice" role="status"><span aria-hidden="true">✓</span>{notice}</p>}
    {error && !closing && <p className="cash-error" role="alert">{error}</p>}
    {phase === 'loading' ? <p role="status">Consultando caja…</p> : phase === 'error' ?
      <Button variant="secondary" onClick={() => { setError(''); setSummary(null); setSummaryError(''); setPhase('loading'); setVersion(value => value + 1) }}>Volver a consultar</Button> :
      current ? <>

        <MobileCashOverview current={current} summary={summary} error={summaryError} saving={saving}
          onClose={() => { setClosing(true); setReview(null); setError(''); setNotice('') }} onExpense={onAddExpense} />
        <DesktopCashOverview key={current.id_sesion_caja} current={current} summary={summary} error={summaryError} saving={saving}
          onClose={() => { setClosing(true); setReview(null); setError(''); setNotice('') }}
          onRefresh={() => { setSummary(null); setSummaryError(''); setVersion(v => v + 1) }} />
        {closing && createPortal(<dialog ref={closingDialog} className="cash-closing-dialog" aria-labelledby="cash-closing-title"
          onCancel={event => { event.preventDefault(); if (!busy.current) { setClosing(false); setReview(null); setError('') } }}>
          <button type="button" className="cash-dialog-close icon-btn" aria-label="Cerrar formulario" disabled={saving}
            onClick={() => { setClosing(false); setReview(null); setError('') }}>×</button>
          <form className="cash-form cash-closing-form" onSubmit={reviewClosing}>
            <h3 id="cash-closing-title">Cierre del turno</h3>
            {error && <p className="cash-error" role="alert">{error}</p>}
            <p className="cash-hint">Cuenta el efectivo disponible. Al confirmar, se cerrará la caja para todo el equipo.</p>
            <fieldset disabled={saving || review !== null}>
              <Input label="Efectivo contado (Q)" value={counted} required inputMode="decimal" maxLength={11}
                placeholder="0.00" onChange={event => setCounted(event.target.value)} />
              <Input label="Observación del cierre (opcional)" value={closingNote} maxLength={100}
                onChange={event => setClosingNote(event.target.value)} />
              {!review && <div className="cash-actions">
                <Button variant="primary" type="submit">Revisar cierre</Button>
                <Button variant="secondary" className="cash-secondary" onClick={() => { setClosing(false); setError('') }}>Cancelar</Button>
              </div>}
            </fieldset>
            {review && <div className="cash-confirmation" role="group" aria-labelledby="cash-confirm-title">
              <h3 id="cash-confirm-title">Confirmar cierre</h3>
              <p>Efectivo contado: <strong>{money(review.amount)}</strong>.</p>
              <div className="cash-actions">
                <Button variant="danger" className="cash-close-button" disabled={saving} onClick={confirmClosing}>{saving ? 'Cerrando caja…' : 'Confirmar cierre'}</Button>
                <Button variant="secondary" className="cash-secondary" disabled={saving} onClick={() => setReview(null)}>Volver a editar</Button>
              </div>
            </div>}
          </form></dialog>, document.body)}
      </> : <div className="cash-closed-layout">
        <section className="cash-card cash-open-card" aria-labelledby="cash-open-title">
          <header className="cash-card-header"><h2 id="cash-open-title">Abrir caja</h2><span className="cash-state-badge">Cerrada</span></header>
        {available.length === 0 ? <p className="cash-hint">No hay cajas activas disponibles para abrir.</p> :
          <form className="cash-form cash-open-form" onSubmit={submit}>
            <p className="cash-hint">Abre el turno con el efectivo inicial disponible en caja.</p>
            <fieldset disabled={saving}>
              <div className="field"><label htmlFor="opening-cash">Caja</label>
                <select className="input" id="opening-cash" value={selected} required onChange={event => setSelected(event.target.value)}>
                  <option value="" disabled>Selecciona una caja</option>
                  {available.map(item => <option key={item.idCaja} value={item.idCaja}>{item.nombre}</option>)}
                </select>
              </div>
              <Input label="Monto inicial (Q)" inputMode="decimal" value={amount} required maxLength={11}
                placeholder="0.00" onChange={event => setAmount(event.target.value)} />
              <Input label="Observación (opcional)" value={note} maxLength={100} onChange={event => setNote(event.target.value)} />
              <Button variant="primary" type="submit">{saving ? 'Abriendo caja…' : 'Abrir caja'}</Button>
            </fieldset>
          </form>}
        </section>
        {result && <section className="cash-card cash-closing-result" aria-labelledby="cash-result-title">
          <header className="cash-card-header">
            <h2 id="cash-result-title">Último cierre</h2>
            <span className="cash-card-meta">Turno {result.id_sesion_caja} · {new Date(result.fecha_cierre).toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' })}</span>
          </header>
          <dl className="cash-result-tiles">
            <div><dt>Monto esperado</dt><dd>{money(result.monto_esperado)}</dd></div>
            <div><dt>Efectivo contado</dt><dd>{money(result.monto_contado)}</dd></div>
            <div className={result.diferencia === 0 ? 'is-even' : result.diferencia > 0 ? 'is-over' : 'is-short'}>
              <dt>{result.diferencia === 0 ? 'Sin diferencia' : result.diferencia > 0 ? 'Sobrante' : 'Faltante'}</dt>
              <dd>{money(Math.abs(result.diferencia))}</dd></div>
          </dl>
        </section>}
      </div>}
  </section>
}
