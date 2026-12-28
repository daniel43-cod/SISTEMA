import { requestJson } from '../../../shared/api/httpClient.ts'
import { ApiError } from '../../../shared/api/ApiError.ts'

// Productos más vendidos por unidades: de una sesión de caja o de un mes.
export type TopProduct = { idProducto: number; nombre: string; unidades: number; monto: number }
export type TopProductsQuery = { idSesionCaja: number } | { anio: number; mes: number }

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function parseTopProducts(value: unknown, top: number): TopProduct[] {
  if (!record(value) || !Array.isArray(value.productos) || value.productos.length > top ||
    !value.productos.every(p => record(p) && Number.isSafeInteger(p.idProducto) && Number(p.idProducto) > 0 &&
      typeof p.nombre === 'string' && Number.isSafeInteger(p.unidades) && Number(p.unidades) >= 0 &&
      typeof p.monto === 'number' && Number.isFinite(p.monto)) ||
    new Set(value.productos.map(p => (p as TopProduct).idProducto)).size !== value.productos.length)
    throw new ApiError('El servidor devolvió datos de productos más vendidos inválidos.')
  return value.productos as TopProduct[]
}

export async function loadTopProducts(token: string, query: TopProductsQuery, top: number, signal: AbortSignal) {
  const params = new URLSearchParams({ top: String(top) })
  if ('idSesionCaja' in query) params.set('idSesionCaja', String(query.idSesionCaja))
  else { params.set('anio', String(query.anio)); params.set('mes', String(query.mes)) }
  return parseTopProducts(await requestJson('/reportes/productos-mas-vendidos?' + params, { token, signal }), top)
}
