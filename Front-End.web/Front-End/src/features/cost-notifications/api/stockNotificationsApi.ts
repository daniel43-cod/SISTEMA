import { requestJson } from '../../../shared/api/httpClient.ts'
import { ApiError } from '../../../shared/api/ApiError.ts'

// Aviso de stock: el producto quedó en su mínimo o debajo (agotado cuando llega a 0).
export type StockNotification = {
  idNotificacion: number; idProducto: number; producto: string
  stock: number; stockMinimo: number; agotado: boolean; version: number; fecha: string
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
const id = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
const units = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

export function parseStockNotifications(value: unknown): StockNotification[] {
  if (!Array.isArray(value) || !value.every(n => object(n) && id(n.idNotificacion) && id(n.idProducto) && id(n.version) &&
      typeof n.producto === 'string' && units(n.stock) && units(n.stockMinimo) && n.stock <= n.stockMinimo &&
      n.agotado === (n.stock === 0) && typeof n.fecha === 'string' && Number.isFinite(Date.parse(n.fecha))) ||
      new Set(value.map(n => n.idNotificacion)).size !== value.length)
    throw new ApiError('La respuesta de avisos de stock no tiene el formato esperado.')
  return value as StockNotification[]
}

export function describeStock(item: Pick<StockNotification, 'stock' | 'stockMinimo' | 'agotado'>) {
  const plural = (n: number) => n === 1 ? '1 unidad' : `${n} unidades`
  return item.agotado ? `Sin existencias; mínimo ${plural(item.stockMinimo)}.`
    : `${item.stock === 1 ? 'Queda' : 'Quedan'} ${plural(item.stock)}; mínimo ${plural(item.stockMinimo)}.`
}

export async function listStockNotifications(token: string, signal?: AbortSignal) {
  return parseStockNotifications(await requestJson('/NotificacionesStock', { token, signal }))
}
// version identifica el aviso visto: si otra venta lo actualizó, no se elimina.
export async function deleteStockNotification(token: string, notification: Pick<StockNotification, 'idNotificacion' | 'version'>) {
  await requestJson(`/NotificacionesStock/${notification.idNotificacion}?version=${notification.version}`, { method: 'DELETE', token })
}
