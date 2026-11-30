import { requestJson } from '../../../shared/api/httpClient.ts'
import { ApiError } from '../../../shared/api/ApiError.ts'
import type { SaleDraft } from '../utils/saleSearch.ts'
import { saleTotals } from '../utils/saleValidation.ts'
import type { SaleProduct } from '../utils/saleValidation.ts'

export type EditLine = { idProducto: number | null; idSurtido: number | null; idProductoPresentacion: number; cantidad: number; descuento: number; unidadesDescontadas: number; componentes: { id_producto: number; cantidad: number }[] }
export type SaleEdit = { idVenta: number; idCliente: number; observacion: string | null; tipoIdentificacionReceptor: string | null; identificacionReceptor: string | null; nombreReceptor: string | null; puedeEditar: boolean; motivoBloqueo: string | null; detalles: EditLine[] }
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
const id = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0
const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0
export function parseSaleEdit(v: unknown, expected: number): SaleEdit {
  if (!obj(v) || v.idVenta !== expected || !id(v.idCliente) || typeof v.puedeEditar !== 'boolean'
    || (v.motivoBloqueo !== null && typeof v.motivoBloqueo !== 'string')
    || ['observacion', 'tipoIdentificacionReceptor', 'identificacionReceptor', 'nombreReceptor'].some(k => v[k] !== null && typeof v[k] !== 'string')
    || !Array.isArray(v.detalles) || !v.detalles.length || !v.detalles.every(d => obj(d) &&
      ((id(d.idProducto) && d.idSurtido === null) || (id(d.idSurtido) && d.idProducto === null)) && id(d.idProductoPresentacion)
      && id(d.cantidad) && amount(d.descuento) && id(d.unidadesDescontadas) && Array.isArray(d.componentes)
      && d.componentes.every(c => obj(c) && id(c.id_producto) && id(c.cantidad))))
    throw new ApiError('Los datos para editar la venta no tienen el formato esperado.')
  return v as SaleEdit
}
export async function loadSaleEdit(idVenta: number, token: string, signal?: AbortSignal) {
  return parseSaleEdit(await requestJson(`/Venta/edicion/${idVenta}`, { token, signal }), idVenta)
}
// Las unidades ya descontadas pueden reutilizarse al reemplazar el detalle de la venta.
export function editingProducts(products: SaleProduct[], original: EditLine[]): SaleProduct[] {
  const restored = new Map<number, number>()
  for (const line of original) for (const c of line.idProducto ? [{ id_producto: line.idProducto, cantidad: line.unidadesDescontadas }] : line.componentes)
    restored.set(c.id_producto, (restored.get(c.id_producto) ?? 0) + c.cantidad)
  return products.map(p => ({ ...p, stock: p.stock + (p.id_surtido ? 0 : restored.get(p.id_producto) ?? 0),
    componentes: p.componentes?.map(c => ({ ...c, stock: c.stock + (restored.get(c.id_producto) ?? 0) })) }))
}
export function editingRows(products: SaleProduct[], original: EditLine[]): SaleDraft[] {
  return original.map((d, key) => {
    const p = products.find(p => d.idSurtido ? p.id_surtido === d.idSurtido : !p.id_surtido && p.id_producto === d.idProducto)
    const pr = p?.presentaciones.find(pr => pr.id_producto_presentacion === d.idProductoPresentacion)
    if (!p || !pr) throw new Error('Un producto o presentación de esta venta ya no está disponible. Revisa su configuración antes de editarla.')
    return { key, text: `${p.nombre} · ${pr.presentacion}`, selection: { product: p, presentation: pr, quantity: String(d.cantidad), discount: String(d.descuento), componentes: d.componentes } }
  })
}
export function editSaleBody(original: SaleEdit, clientId: number, note: string, rows: SaleDraft[]) {
  if (!id(clientId)) throw new Error('Selecciona un cliente.')
  if (rows.some(r => !r.selection)) throw new Error('Completa o elimina los productos pendientes.')
  const lines = rows.flatMap(r => r.selection ? [r.selection] : [])
  saleTotals(lines)
  return { id_cliente: clientId, observacion: note, tipo_identificacion_receptor: original.tipoIdentificacionReceptor,
    identificacion_receptor: original.identificacionReceptor, nombre_receptor: original.nombreReceptor,
    detalles: lines.map(l => ({ id_producto: l.product.id_surtido ? null : l.product.id_producto, id_surtido: l.product.id_surtido ?? null,
      id_producto_presentacion: l.presentation.id_producto_presentacion, cantidad: Number(l.quantity), descuento: Number((l.discount?.trim() || '0').replace(',', '.')),
      ...(l.product.id_surtido ? { componentes: l.componentes } : {}) })) }
}
export async function updateSale(idVenta: number, body: ReturnType<typeof editSaleBody>, token: string) {
  await requestJson(`/Venta/modificar/${idVenta}`, { method: 'PUT', token, body, validationMessages: true })
}
