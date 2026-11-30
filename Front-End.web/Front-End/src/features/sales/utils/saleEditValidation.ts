import type { SaleDraft } from './saleSearch.ts'
import { cashCents, saleLineTotal } from './saleValidation.ts'

export type SaleEditIssue = { field: string; message: string }
export function saleEditIssues(client: number, rows: SaleDraft[]): SaleEditIssue[] {
  const issues: SaleEditIssue[] = []
  if (!Number.isSafeInteger(client) || client <= 0) issues.push({ field: 'client', message: 'Selecciona un cliente de las coincidencias.' })
  if (!rows.length) issues.push({ field: 'products', message: 'Agrega al menos un producto.' })
  for (const row of rows) {
    const line = row.selection
    if (!line) { issues.push({ field: 'products', message: 'Selecciona o elimina el producto pendiente.' }); continue }
    if (!/^[0-9]+$/.test(line.quantity) || !Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) < 1 || Number(line.quantity) > 2147483647) {
      issues.push({ field: `quantity-${row.key}`, message: 'Ingresa una cantidad entera mayor a cero.' }); continue
    }
    const discount = cashCents(line.discount?.trim() || '0')
    const gross = Math.round(line.presentation.precio * 100) * Number(line.quantity)
    if (discount === null || discount >= gross) {
      issues.push({ field: `discount-${row.key}`, message: discount === null ? 'Ingresa un descuento válido con máximo dos decimales.' : 'El descuento debe ser menor al importe del producto.' }); continue
    }
    try { saleLineTotal(line) }
    catch (e) { issues.push({ field: `${line.product.id_surtido ? 'composition' : 'quantity'}-${row.key}`, message: e instanceof Error ? e.message : 'Revisa los datos del producto.' }) }
  }
  return issues
}
