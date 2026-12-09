import { ApiError } from '../../../shared/api/ApiError.ts'
import { requestJson } from '../../../shared/api/httpClient.ts'

const businessDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Guatemala', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function currentSalesDate() {
  const parts = Object.fromEntries(businessDate.formatToParts(new Date()).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

type PeriodTotal = { periodo: string; total: number; cantidad: number }

// La API agrupa y suma en una sola consulta; solo devuelve los períodos que tienen ventas.
async function loadPeriodTotals(token: string, desde: string, hasta: string, agrupar: 'dia' | 'mes', signal: AbortSignal) {
  const params = new URLSearchParams({ desde, hasta, agrupar })
  const value = await requestJson('/Venta/totales-periodo?' + params, { token, signal })
  const pattern = agrupar === 'dia' ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}$/
  if (!Array.isArray(value) || !value.every(item => item && typeof item === 'object' &&
      typeof item.periodo === 'string' && pattern.test(item.periodo) &&
      typeof item.total === 'number' && Number.isFinite(item.total) &&
      Number.isSafeInteger(item.cantidad) && item.cantidad > 0) ||
      new Set(value.map(item => item.periodo)).size !== value.length)
    throw new ApiError('Los totales de venta no tienen el formato esperado.')
  return value as PeriodTotal[]
}

// Coloca cada total en su posición (día o mes) y deja en 0 los períodos sin ventas.
function fillTotals(items: PeriodTotal[], length: number, position: (periodo: string) => number) {
  const totals = Array<number>(length).fill(0)
  for (const item of items) {
    const index = position(item.periodo)
    if (!Number.isInteger(index) || index < 0 || index >= length)
      throw new ApiError('Una venta tiene una fecha fuera del período del reporte.')
    totals[index] = item.total
  }
  return totals
}

export async function loadMonthlySales(token: string, today: string, signal: AbortSignal) {
  const year = today.slice(0, 4)
  const items = await loadPeriodTotals(token, `${year}-01-01`, today, 'mes', signal)
  return fillTotals(items, Number(today.slice(5, 7)),
    periodo => periodo.slice(0, 4) === year ? Number(periodo.slice(5, 7)) - 1 : -1)
}

export async function loadDailySales(token: string, today: string, signal: AbortSignal) {
  const month = today.slice(0, 7)
  const items = await loadPeriodTotals(token, `${month}-01`, today, 'dia', signal)
  return fillTotals(items, Number(today.slice(8)),
    periodo => periodo.slice(0, 7) === month ? Number(periodo.slice(8)) - 1 : -1)
}
