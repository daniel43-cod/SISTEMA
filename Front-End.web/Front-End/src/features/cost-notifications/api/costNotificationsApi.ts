import { requestJson } from '../../../shared/api/httpClient.ts'
import { ApiError } from '../../../shared/api/ApiError.ts'

export type NotificationPrice = { presentacion: string; unidades: number; precio: number; bajoCosto: boolean }
export type CostNotification = {
  idNotificacion: number; idProducto: number; producto: string; idCompra: number
  costoAnterior: number; costoNuevo: number; costoPromedio: number; fecha: string
  precios: NotificationPrice[]; surtidos: string[]
}

const cents = new Intl.NumberFormat("es-GT", { style: "currency", currency: "GTQ" })
const precise = new Intl.NumberFormat("es-GT", { style: "currency", currency: "GTQ", minimumFractionDigits: 2, maximumFractionDigits: 4 })

// Con un cambio de centavos en el fardo, el costo por unidad se vería igual a dos decimales:
// en ese caso se muestran hasta cuatro para que la diferencia sea visible.
export function formatCostChange(anterior: number, nuevo: number): [string, string] {
  const format = cents.format(anterior) === cents.format(nuevo) ? precise : cents
  return [format.format(anterior), format.format(nuevo)]
}

// Precio mínimo que acepta la venta: el primer centavo por encima del costo de las unidades.
export function minimumPrice(costoPromedio: number, unidades: number) {
  return (Math.floor(Math.round(costoPromedio * unidades * 1e6) / 1e4) + 1) / 100
}
export const formatPrice = (value: number) => cents.format(value)
export const formatUnitCost = (value: number) => (cents.format(value) === precise.format(value) ? cents : precise).format(value)

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
const id = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

export function parseCostNotifications(value: unknown): CostNotification[] {
  if (!Array.isArray(value) || !value.every(n => object(n) && id(n.idNotificacion) && id(n.idProducto) && id(n.idCompra) &&
      typeof n.producto === 'string' && amount(n.costoAnterior) && amount(n.costoNuevo) && amount(n.costoPromedio) &&
      typeof n.fecha === 'string' && Number.isFinite(Date.parse(n.fecha)) &&
      Array.isArray(n.precios) && n.precios.every(p => object(p) && typeof p.presentacion === 'string' && id(p.unidades) &&
        amount(p.precio) && typeof p.bajoCosto === 'boolean') &&
      Array.isArray(n.surtidos) && n.surtidos.every(s => typeof s === 'string')) ||
      new Set(value.map(n => n.idNotificacion)).size !== value.length)
    throw new ApiError('La respuesta de avisos no tiene el formato esperado.')
  return value as CostNotification[]
}
export async function listCostNotifications(token: string, signal?: AbortSignal) {
  return parseCostNotifications(await requestJson('/NotificacionesCosto', { token, signal }))
}
// idCompra identifica la versión vista: si otra compra actualizó el aviso, no se elimina.
export async function deleteCostNotification(token: string, notification: Pick<CostNotification, 'idNotificacion' | 'idCompra'>) {
  await requestJson(`/NotificacionesCosto/${notification.idNotificacion}?idCompra=${notification.idCompra}`, { method: 'DELETE', token })
}

// Compras y productos avisan que los avisos pudieron cambiar, sin conocer la campana.
export const COST_NOTIFICATIONS_EVENT = 'cost-notifications-changed'
export function refreshCostNotifications() {
  window.dispatchEvent(new Event(COST_NOTIFICATIONS_EVENT))
}
