// Mensaje de la lista de compra (Inventario › Por reponer) para WhatsApp o para copiar.
// Cada línea empieza con la cantidad y la presentación y luego el producto («2 Caja COLOMBINA»); sin cantidad válida, solo el nombre.
export type RestockMessageRow = { nombre: string; quantity: string; presentation?: string | null }

const day = new Intl.DateTimeFormat('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' })

export function restockMessage(rows: RestockMessageRow[], date: Date) {
  const lines = rows.map(row => {
    const text = row.quantity.trim()
    const amount = Number(text)
    const quantity = text && Number.isInteger(amount) && amount > 0 ? `${amount} ${row.presentation ? `${row.presentation} ` : ''}` : ''
    return `• ${quantity}${row.nombre}`
  })
  return [`*Lista de compra* (${day.format(date)})`, '', ...lines].join('\n')
}
