import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../../../shared/api/ApiError'
import { Button } from '../../../shared/ui/Button'
import { createDeliveryZone, listDeliveryZones, updateDeliveryZone, validateZone } from '../api/deliveryZonesApi'
import type { DeliveryZone } from '../api/deliveryZonesApi'
import './DeliveryZonesDialog.css'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })

// Crear y editar zonas activas. No activa ni desactiva zonas.
export function DeliveryZonesDialog({ token, onClose, onExpired }: { token: string; onClose: () => void; onExpired: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const minimumInput = useRef<HTMLInputElement>(null)
  const [invalidField, setInvalidField] = useState<'nombre' | 'minimoCompra' | null>(null)
  const [zones, setZones] = useState<DeliveryZone[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<DeliveryZone | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [minimum, setMinimum] = useState('')
  const [formError, setFormError] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const panel = dialog.current, focus = document.activeElement
    const overflow = document.body.style.overflow
    panel?.showModal(); document.body.style.overflow = 'hidden'
    return () => { panel?.close(); document.body.style.overflow = overflow; if (focus instanceof HTMLElement && focus.isConnected) focus.focus() }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setLoadError('')
    void listDeliveryZones(token, controller.signal).then(v => { if (!controller.signal.aborted) setZones(v) })
      .catch(failure => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onExpired()
        else setLoadError(failure instanceof Error ? failure.message : 'No se pudieron cargar las zonas.')
      }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, revision, onExpired])

  // Formulario cerrado vuelve a la lista. Sin zonas, el formulario se muestra siempre.
  function resetForm() { setCreating(false); setEditing(null); setName(''); setMinimum(''); setFormError(''); setInvalidField(null) }
  function startEdit(zone: DeliveryZone) {
    setEditing(zone); setName(zone.nombre); setMinimum(zone.minimoCompra.toFixed(2)); setFormError(''); setInvalidField(null); setStatus('')
  }
  const showForm = creating || editing !== null || zones.length === 0
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const input = validateZone(name, minimum)
    if ('field' in input) {
      // El cursor va al campo que falta para que se pueda escribir de inmediato.
      setFormError(input.message); setInvalidField(input.field); setStatus('')
      const target = input.field === 'nombre' ? nameInput.current : minimumInput.current
      target?.focus(); target?.select()
      return
    }
    setSaving(true); setFormError(''); setInvalidField(null); setStatus('')
    try {
      const saved = editing ? await updateDeliveryZone(token, editing.idZonaEntrega, input) : await createDeliveryZone(token, input)
      // Al crear no se muestra mensaje: la zona aparece en la lista.
      if (editing) setStatus(`Zona "${saved.nombre}" actualizada.`)
      resetForm(); setRevision(v => v + 1)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired()
      else setFormError(failure instanceof Error ? failure.message : 'No se pudo guardar la zona.')
    } finally { setSaving(false) }
  }

  return createPortal(<dialog ref={dialog} className="sales-page sale-list-page sale-payment-dialog orders-dialog zones-dialog" aria-labelledby="zones-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose() }}>
    <section className="sales-card">
      <div className="sales-heading"><h2 id="zones-title">Zonas de entrega</h2>
        <div className="zones-heading-actions">
          {/* Solo con la lista visible; sin zonas el formulario ya está abierto. */}
          {!loading && !loadError && !showForm && <Button variant="primary" onClick={() => { setStatus(''); setCreating(true) }}>Crear zona</Button>}
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cerrar</Button>
        </div></div>

      {status && <p role="status" className="zones-status">{status}</p>}

      {loading ? <p role="status">Cargando zonas…</p>
        : loadError ? <div role="alert"><p>{loadError}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button></div>
        : showForm ? <form className="zones-form" onSubmit={event => void submit(event)} noValidate aria-label={editing ? 'Editar zona' : 'Nueva zona'}>
        <h3>{editing ? `Editar "${editing.nombre}"` : zones.length ? 'Nueva zona' : 'Todavía no hay zonas de entrega. Crea la primera.'}</h3>
        <label>Nombre<input ref={nameInput} autoFocus value={name} maxLength={100} disabled={saving} autoComplete="off"
          aria-invalid={invalidField === 'nombre' || undefined} aria-describedby={invalidField === 'nombre' ? 'zones-form-error' : undefined}
          onChange={e => { setName(e.target.value); setFormError(''); setInvalidField(null) }} placeholder="Ej. Zona 1, Mixco" /></label>
        <label>Mínimo de compra (Q)<input ref={minimumInput} value={minimum} inputMode="decimal" maxLength={12} disabled={saving} autoComplete="off"
          aria-invalid={invalidField === 'minimoCompra' || undefined} aria-describedby={invalidField === 'minimoCompra' ? 'zones-form-error' : undefined}
          onChange={e => { setMinimum(e.target.value); setFormError(''); setInvalidField(null) }} placeholder="0.00" /></label>
        <div className="zones-form-actions">
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Guardando…' : editing
            ? <><span className="zones-label-long">Guardar cambios</span><span className="zones-label-short">Guardar</span></>
            : 'Agregar zona'}</Button>
          {/* Sin zonas no hay lista a la cual volver: solo se cierra la ventana. */}
          {zones.length > 0 && <Button variant="secondary" disabled={saving} onClick={resetForm}>Cancelar</Button>}
        </div>
        {formError && <p role="alert" id="zones-form-error" className="zones-error">{formError}</p>}
      </form>
        : <>
          <div className="sales-table-scroll zones-cards" role="region" aria-label="Zonas de entrega activas" tabIndex={0}><table className="zones-table">
          <thead><tr><th scope="col">Zona</th><th scope="col" className="sale-list-money">Mínimo de compra</th><th scope="col"><span className="zones-sr-only">Acciones</span></th></tr></thead>
          <tbody>{zones.map(zone => <tr key={zone.idZonaEntrega}>
            <td data-label="Zona">{zone.nombre}</td><td data-label="Mínimo de compra" className="sale-list-money">{money.format(zone.minimoCompra)}</td>
            <td className="zones-actions"><Button variant="secondary" size="sm" disabled={saving} aria-label={`Editar zona ${zone.nombre}`}
              onClick={() => startEdit(zone)}>Editar</Button></td>
          </tr>)}</tbody>
        </table></div>
        </>}
    </section>
  </dialog>, document.body)
}
