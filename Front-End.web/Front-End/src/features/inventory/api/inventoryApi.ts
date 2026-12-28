import { requestJson } from '../../../shared/api/httpClient'
import { ApiError } from '../../../shared/api/ApiError'

export type InventoryItem = {
  idProducto: number; 
  codigoBarra: string | null; 
  nombre: string; 
  marca: string
  stockMinimo?: number | null; categoria?: string;
  stock: number; 
  precioPromedioCompra: number | null;
  valorInventario: number | null;
  // Último movimiento: fecha de la última venta (hora del negocio); null si nunca se vendió.
  ultimaVenta?: string | null;
}
export type InventoryPageData = {
  totalProductos?: number; productosStockBajo?: number; productosAgotados?: number;
  pagina: number; tamanoPagina: number; total: number; valorInventarioTotal: number; productosSinCosto: number; items: InventoryItem[]
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
export async function listInventory(page: number, text: string, token: string, signal: AbortSignal, filters: { idCategoria?: number; idMarca?: number; estadoStock?: string; diasSinVenta?: 30 | 60 | 90 } = {}): Promise<InventoryPageData> {
  const params = new URLSearchParams({ pagina: String(page), tamanoPagina: '25' })
  if (text.trim()) params.set('texto', text.trim())
  if (filters.idCategoria) params.set('idCategoria', String(filters.idCategoria))
  if (filters.idMarca) params.set('idMarca', String(filters.idMarca))
  if (filters.estadoStock) params.set('estadoStock', filters.estadoStock)
  if (filters.diasSinVenta) params.set('diasSinVenta', String(filters.diasSinVenta))
  const result = await requestJson(`/Productos/inventario?${params}`, { token, signal })
  if (!record(result) || result.pagina !== page || result.tamanoPagina !== 25 ||
    typeof result.valorInventarioTotal !== 'number' || !Number.isFinite(result.valorInventarioTotal) ||
    !Number.isSafeInteger(result.productosSinCosto) || Number(result.productosSinCosto) < 0 ||
    !Number.isSafeInteger(result.total) || Number(result.total) < 0 || !Array.isArray(result.items) ||
    result.items.length > 25 || result.items.length > Number(result.total) ||
    !result.items.every(item => record(item) && Number.isSafeInteger(item.idProducto) && Number(item.idProducto) > 0 &&
      (item.codigoBarra === null || typeof item.codigoBarra === 'string') &&
      typeof item.nombre === 'string' && typeof item.marca === 'string' && Number.isSafeInteger(item.stock) &&
      (item.ultimaVenta === undefined || item.ultimaVenta === null || (typeof item.ultimaVenta === 'string' && Number.isFinite(Date.parse(item.ultimaVenta)))) &&
      (item.valorInventario === null || (typeof item.valorInventario === 'number' && Number.isFinite(item.valorInventario))) &&
      (item.precioPromedioCompra === null || (typeof item.precioPromedioCompra === 'number' &&
        Number.isFinite(item.precioPromedioCompra) && item.precioPromedioCompra >= 0))) ||
    new Set(result.items.map(item => item.idProducto)).size !== result.items.length)
    throw new ApiError('El servidor devolvió datos de inventario inválidos.')
  for (const key of ['totalProductos', 'productosStockBajo', 'productosAgotados'])
    if (result[key] !== undefined && (!Number.isSafeInteger(result[key]) || Number(result[key]) < 0))
      throw new ApiError('El resumen de inventario no es válido.')
  return result as InventoryPageData
}
