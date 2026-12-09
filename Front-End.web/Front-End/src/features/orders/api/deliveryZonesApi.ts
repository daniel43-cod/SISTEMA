import { requestJson } from '../../../shared/api/httpClient.ts'
import { ApiError } from '../../../shared/api/ApiError.ts'

// Zonas activas administradas desde Pedidos. El pedido debe SUPERAR el mínimo de su zona.
export type DeliveryZone = { idZonaEntrega: number; nombre: string; minimoCompra: number }
export type DeliveryZoneInput = { nombre: string; minimoCompra: number }

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
function zone(v: unknown): v is DeliveryZone {
  return record(v) && Number.isSafeInteger(v.idZonaEntrega) && Number(v.idZonaEntrega) > 0 &&
    typeof v.nombre === 'string' && v.nombre.trim().length > 0 &&
    typeof v.minimoCompra === 'number' && Number.isFinite(v.minimoCompra) && v.minimoCompra > 0
}
export function parseDeliveryZones(value: unknown): DeliveryZone[] {
  if (!Array.isArray(value) || !value.every(zone) || new Set(value.map(z => z.idZonaEntrega)).size !== value.length)
    throw new ApiError('Las zonas de entrega no tienen el formato esperado.')
  return value
}

// Acepta "150", "150.5" o "150.50"; mayor a Q0.00 y máximo Q99,999,999.99, como valida la API.
export function parseZoneMinimum(text: string): number | null {
  const value = text.trim().replace(/^Q\s*/i, '')
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return null
  const amount = Number(value)
  return amount > 0 ? amount : null
}
// El error indica el campo para poner el cursor ahí y marcarlo.
export type ZoneFieldError = { field: 'nombre' | 'minimoCompra'; message: string }
export function validateZone(name: string, minimum: string): DeliveryZoneInput | ZoneFieldError {
  const nombre = name.trim()
  if (!nombre) return { field: 'nombre', message: 'Escribe el nombre de la zona.' }
  if (nombre.length > 100) return { field: 'nombre', message: 'El nombre admite hasta 100 caracteres.' }
  const minimoCompra = parseZoneMinimum(minimum)
  if (minimoCompra === null)
    return { field: 'minimoCompra', message: minimum.trim() ? 'El mínimo debe ser mayor a Q0.00, con hasta dos decimales (ej. 150 o 150.50).' : 'Escribe el mínimo de compra.' }
  return { nombre, minimoCompra }
}

export async function listDeliveryZones(token: string, signal?: AbortSignal) {
  return parseDeliveryZones(await requestJson('/zonas-entrega', { token, signal }))
}
// Traduce los conflictos conocidos a mensajes claros; el resto conserva el mensaje seguro del cliente HTTP.
async function save(path: string, method: 'POST' | 'PUT', token: string, body: DeliveryZoneInput) {
  try {
    const result = await requestJson(path, { method, token, body, validationMessages: true })
    if (!zone(result)) throw new ApiError('La zona guardada no tiene el formato esperado.')
    return result
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 409)
      throw new ApiError('Ya existe una zona de entrega con ese nombre (puede estar inactiva).', 409)
    if (failure instanceof ApiError && failure.status === 404)
      throw new ApiError('La zona ya no existe o está inactiva. Actualiza la lista.', 404)
    throw failure
  }
}
export const createDeliveryZone = (token: string, body: DeliveryZoneInput) => save('/zonas-entrega', 'POST', token, body)
export const updateDeliveryZone = (token: string, id: number, body: DeliveryZoneInput) => save('/zonas-entrega/' + id, 'PUT', token, body)
