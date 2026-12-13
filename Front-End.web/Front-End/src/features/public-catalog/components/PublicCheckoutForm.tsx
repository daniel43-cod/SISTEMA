import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { CartItem } from '../types/product'
import { loadDeliveryZones, submitPublicOrder } from '../api/publicOrdersApi'
import type { DeliveryZone, PublicOrder } from '../api/publicOrdersApi'
import { createOperationId } from '../../sales/utils/operationId'
import { ApiError } from '../../../shared/api/ApiError'
import { Button } from '../../../shared/ui/Button'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
// Largo máximo de la dirección (con contador a la vista).
const ADDRESS_MAX = 160
export function PublicCheckoutForm({ items, total, onBack, onBusy, onSuccess, onAddMore }: {
  items: CartItem[]; total: number; onBack: () => void; onBusy: (value: boolean) => void; onSuccess: (order: { idPedido: number; total: number }) => void
  onAddMore?: () => void
}) {
  const [zones, setZones] = useState<DeliveryZone[]>([])
  const [loading, setLoading] = useState(true)
  const [zoneError, setZoneError] = useState('')
  const [revision, setRevision] = useState(0)
  const [zoneId, setZoneId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [references, setReferences] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const pending = useRef<PublicOrder | null>(null)
  const busy = useRef(false)
  const alive = useRef(true)
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const zoneRef = useRef<HTMLSelectElement>(null)
  const minimumRef = useRef<HTMLParagraphElement>(null)
  // Mensajes por campo al presionar "Enviar pedido" (el botón no se bloquea por datos incompletos).
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string; zone?: string }>({})
  const [minimumWarning, setMinimumWarning] = useState(false)
  useEffect(() => { alive.current = true; nameRef.current?.focus(); return () => { alive.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setZoneError('')
    void loadDeliveryZones(controller.signal).then(result => { if (!controller.signal.aborted) setZones(result) })
      .catch(failure => { if (!controller.signal.aborted) setZoneError(failure instanceof Error ? failure.message : 'No se pudieron cargar las zonas.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [revision])
  const zone = zones.find(z => z.idZonaEntrega === Number(zoneId))
  const enough = !!zone && Math.round(total * 100) > Math.round(zone.minimoCompra * 100)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    setError('')
    if (!uncertain) {
      // 1. Campos obligatorios: mensaje debajo de cada uno y se lleva al cliente al primero que falta.
      const errors: typeof fieldErrors = {}
      if (!name.trim()) errors.name = 'El nombre es obligatorio.'
      if (!phone) errors.phone = 'El teléfono es obligatorio.'
      else if (!/^[0-9]{8}$/.test(phone)) errors.phone = 'El teléfono debe tener 8 dígitos.'
      if (loading) errors.zone = 'Espera a que carguen las zonas de entrega.'
      else if (zoneError || !zones.length) errors.zone = 'No hay zonas de entrega disponibles por el momento.'
      else if (!zone) errors.zone = 'Selecciona tu zona de entrega.'
      setFieldErrors(errors)
      const first = errors.name ? nameRef.current : errors.phone ? phoneRef.current : errors.zone ? zoneRef.current : null
      if (first) {
        first.scrollIntoView({ block: 'center', behavior: 'smooth' })
        first.focus({ preventScroll: true })
        return
      }
      // 2. Compra mínima de la zona: aviso naranja resaltado.
      if (!enough) {
        setMinimumWarning(true)
        minimumRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        return
      }
      if (!items.length || items.length > 100) {
        setError('El pedido debe tener entre 1 y 100 presentaciones diferentes.'); return
      }
      if (!zone) return
      try {
        pending.current = { idOperacion: createOperationId(), nombreCliente: name.trim(), telefono: '+502' + phone,
          direccion: address.trim(), referencias: references.trim(), observacion: '', idZonaEntrega: zone.idZonaEntrega,
          detalles: items.map(item => ({ idProductoPresentacion: item.idProductoPresentacion, cantidad: item.cantidad,
            ...(item.idSurtido ? { componentes: item.componentes!.map(c => ({ idProducto: c.idProducto, cantidad: c.cantidad })) } : {}) })) }
      } catch { setError('No se pudo preparar el pedido. Usa un navegador actualizado.'); return }
    }
    if (!pending.current) return
    busy.current = true; setSaving(true); onBusy(true)
    try {
      const result = await submitPublicOrder(pending.current)
      if (alive.current) onSuccess({ idPedido: result.idPedido, total: result.total })
    } catch (failure) {
      if (!alive.current) return
      const ambiguous = !(failure instanceof ApiError) || failure.status === 0 || failure.status === 200 || failure.status === 409 || failure.status >= 500
      setUncertain(ambiguous)
      if (!ambiguous) pending.current = null
      setError(ambiguous ? 'No se pudo confirmar el resultado. Conservamos tu solicitud: puedes reenviarla con la misma clave sin crear otro pedido.' : failure instanceof Error ? failure.message : 'No se pudo enviar el pedido.')
    } finally { busy.current = false; if (alive.current) setSaving(false); onBusy(false) }
  }
  const required = <span className="public-checkout-required" aria-hidden="true"> *</span>
  const optional = <span className="public-checkout-optional"> (opcional)</span>
  const fieldError = (key: keyof typeof fieldErrors) => fieldErrors[key] &&
    <small id={`public-checkout-error-${key}`} className="public-checkout-error" role="alert">{fieldErrors[key]}</small>
  // noValidate: los mensajes son los nuestros (por campo), no los del navegador.
  return <form className="public-checkout" onSubmit={submit} noValidate>
    {/* Pasos del pedido: "1. Productos" regresa al carrito. */}
    <nav className="public-checkout-steps" aria-label="Pasos del pedido">
      <button type="button" className="public-checkout-step-done" disabled={saving || uncertain} onClick={onBack}>
        <span className="public-checkout-step-mark" aria-hidden="true">✓</span>1. Productos ({items.length})
      </button>
      <span className="public-checkout-step-separator" aria-hidden="true">›</span>
      <span className="public-checkout-step-current" aria-current="step">
        <span className="public-checkout-step-mark" aria-hidden="true">2</span>2. Datos para la entrega
      </span>
    </nav>
    <div className="public-checkout-fields">
    <h3 className="public-catalog-sr-only">Datos para la entrega</h3>
    {loading && <p role="status">Cargando zonas de entrega…</p>}
    {zoneError && <div role="alert"><p>{zoneError}</p><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar zonas</Button></div>}
    {!loading && !zoneError && zones.length === 0 && <p role="status">No hay zonas de entrega disponibles por el momento.</p>}
    <fieldset disabled={saving || uncertain}>
      <label><span className="public-checkout-label"><span>Nombre completo{required}</span></span>
        <input ref={nameRef} value={name} required maxLength={150} autoComplete="name" placeholder="Ej. Carlos Enrique Morales"
          aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name ? 'public-checkout-error-name' : undefined}
          onChange={e => { setName(e.target.value); setFieldErrors(v => ({ ...v, name: undefined })) }} />
        {fieldError('name')}</label>
      <div className="public-checkout-delivery-row">
        <label><span className="public-checkout-label"><span>Teléfono{required}</span><small aria-hidden="true">{phone.length}/8</small></span>
          <span className="public-checkout-phone" data-invalid={fieldErrors.phone ? 'true' : undefined}><span>+502</span>
          <input ref={phoneRef} aria-label="Teléfono: 8 dígitos de Guatemala" type="tel" inputMode="numeric" autoComplete="tel-national"
            value={phone} required pattern="[0-9]{8}" maxLength={8} placeholder="12345678"
            aria-invalid={!!fieldErrors.phone} aria-describedby={fieldErrors.phone ? 'public-checkout-error-phone' : undefined}
            onChange={e => { setPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 8)); setFieldErrors(v => ({ ...v, phone: undefined })) }} /></span>
          {fieldError('phone')}</label>
        <label><span className="public-checkout-label"><span>Zona de entrega{required}</span></span>
          <select ref={zoneRef} value={zoneId} required disabled={loading || !!zoneError}
            aria-invalid={!!fieldErrors.zone} aria-describedby={fieldErrors.zone ? 'public-checkout-error-zone' : undefined}
            onChange={e => { setZoneId(e.target.value); setFieldErrors(v => ({ ...v, zone: undefined })); setMinimumWarning(false) }}>
          <option value="">Selecciona tu zona</option>{zones.map(z => <option key={z.idZonaEntrega} value={z.idZonaEntrega}>{z.nombre}</option>)}
        </select>
          {fieldError('zone')}</label>
      </div>
      <label><span className="public-checkout-label"><span>Dirección exacta{optional}</span><small aria-hidden="true">{address.length} / {ADDRESS_MAX}</small></span>
        <textarea value={address} onChange={e => setAddress(e.target.value)} maxLength={ADDRESS_MAX} autoComplete="street-address"
          placeholder="Calle, avenida, número de local, tienda o colonia..." aria-describedby="public-checkout-address-help" />
        <small id="public-checkout-address-help" className="public-checkout-help">Si aún no la tienes a mano, podemos coordinarla al confirmar por WhatsApp.</small></label>
      <label><span className="public-checkout-label"><span>Referencias{optional}</span></span>
        <input value={references} onChange={e => setReferences(e.target.value)} maxLength={300}
          placeholder="Ej. Frente a farmacia, portón azul, esquina..." /></label>
    </fieldset>
    {/* Compra mínima: aviso normal; al intentar enviar sin alcanzarla, naranja y resaltado. */}
    {zone && <p ref={minimumRef} className={minimumWarning && !enough ? 'public-checkout-minimum public-checkout-minimum-warning' : 'public-checkout-minimum'}
      role={minimumWarning && !enough ? 'alert' : 'status'}>
      Para {zone.nombre}, el total debe ser mayor a {money.format(zone.minimoCompra)}.{!enough && ' Agrega más productos para continuar.'}
      {/* Enlace pequeño: cierra el carrito (los datos escritos se conservan) y lleva a las categorías. */}
      {minimumWarning && !enough && onAddMore && <button type="button" className="public-checkout-add-more" onClick={onAddMore}>
        Agregar más productos →</button>}
    </p>}
    {items.length > 100 && <p role="alert">El pedido admite hasta 100 presentaciones diferentes.</p>}
    </div>
    <footer className="public-cart-summary">
      {error && <p role="alert">{error}</p>}
      <p className="public-cart-total">Total estimado <strong>{money.format(total)}</strong></p>
      <div className="public-cart-actions public-checkout-actions">
        <Button variant="secondary" disabled={saving || uncertain} onClick={onBack}>Volver al carrito</Button>
        <Button variant="primary" type="submit" className="public-checkout-confirm" disabled={saving}>
          {saving ? 'Enviando pedido…' : uncertain ? 'Reintentar el mismo pedido' : 'Enviar pedido'}
        </Button>
      </div>
    </footer>
  </form>
}
