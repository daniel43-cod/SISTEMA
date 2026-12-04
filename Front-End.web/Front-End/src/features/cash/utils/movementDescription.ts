// Descripción que vale la pena mostrar de un movimiento de caja.
// Las automáticas ("Pago de venta #12", "Abono de compra #9"…) repiten el tipo de movimiento: no se muestran.
// La de un gasto se muestra sin el prefijo, porque dice en qué se gastó.
export function movementDescription(description: string | null | undefined): string | null {
  const text = description?.trim() ?? ''
  if (!text || /^(Pago|Abono) de (venta|compra) #\d+$/i.test(text)) return null
  return text.replace(/^Gasto registrado:\s*/i, '') || null
}
