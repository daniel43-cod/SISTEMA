import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { currentSalesDate, loadDailySales, loadMonthlySales, summarizeSales } from '../api/salesPeriodApi'
import type { PeriodSales } from '../api/salesPeriodApi'
import { TopProducts } from './TopProducts'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
const axisMoney = new Intl.NumberFormat('es-GT', { maximumFractionDigits: 0 })
const monthName = new Intl.DateTimeFormat('es-GT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthShort = new Intl.DateTimeFormat('es-GT', { month: 'short', timeZone: 'UTC' })
const monthLong = new Intl.DateTimeFormat('es-GT', { month: 'long', timeZone: 'UTC' })
const monthDate = (index: number) => new Date(Date.UTC(2000, index, 1))

// Barra con las esquinas superiores redondeadas.
function barPath(x: number, y: number, width: number, bottom: number) {
  const r = Math.min(4, width / 2, bottom - y)
  return `M${x},${bottom}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${bottom}Z`
}

function SalesPeriodChart({ periods, monthly, today }: { periods: PeriodSales[]; monthly: boolean; today: string }) {
  const chart = useRef<HTMLDivElement>(null)
  const [availableWidth, setAvailableWidth] = useState(0)
  useEffect(() => {
    const element = chart.current
    if (!element) return
    const resize = new ResizeObserver(([entry]) => setAvailableWidth(Math.floor(entry.contentRect.width)))
    resize.observe(element)
    return () => resize.disconnect()
  }, [])

  const totals = periods.map(period => period.total)
  const month = monthLong.format(new Date(`${today}T00:00:00Z`))
  const periodLabel = monthly ? 'Mes del año' : 'Día del mes'
  const label = (index: number) => monthly ? monthLong.format(monthDate(index)) : String(index + 1)
  const fullLabel = (index: number) => monthly ? label(index) : `${index + 1} de ${month}`
  const top = 12
  const bottom = 240
  const intervals = Math.max(1, Math.ceil(Math.max(...totals) / 500))
  const step = Math.max(1, Math.ceil(intervals / 8))
  const tickCount = Math.ceil(intervals / step)
  const max = tickCount * step * 500
  const y = (amount: number) => bottom - amount / max * (bottom - top)
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index * step * 500)
  // Eje de montos en su propia columna fija (no se desplaza): ancho según el número más largo.
  const axisWidth = Math.max(...ticks.map(amount => axisMoney.format(amount).length)) * 8.5 + 10
  const height = bottom + 48
  // Solo las barras se desplazan de lado; ocupan el ancho disponible o más si hay muchos días.
  const width = Math.max(availableWidth, 120, 12 + totals.length * (monthly ? 46 : 28))
  const plotWidth = width - 12
  const barSpace = plotWidth / totals.length
  const barWidth = Math.min(barSpace * .7, 48)

  const table = <div className="report-data-scroll" tabIndex={0} role="region" aria-label={`Totales por ${monthly ? 'mes' : 'día'}`}>
    <table>
      <thead><tr><th scope="col">{monthly ? 'Mes' : 'Fecha'}</th><th scope="col">Total</th></tr></thead>
      <tbody>{totals.map((total, index) => <tr key={index}><td>{label(index)}</td><td>{money.format(total)}</td></tr>)}</tbody>
    </table>
  </div>

  return <div className="daily-sales-layout">
    <figure className="sales-period-figure" role="img" aria-label={`Total vendido por ${monthly ? 'mes del año' : 'día del mes'}, en quetzales`}>
      <figcaption className="sales-period-axis-title">Total vendido (Q)</figcaption>
      <div className="sales-period-frame">
        {/* Eje de montos: columna fija pegada al borde; no se oculta al desplazar las barras. */}
        <svg className="sales-period-axis" viewBox={`0 0 ${axisWidth} ${height}`} style={{ width: axisWidth }} aria-hidden="true">
          {ticks.map(amount => <text key={amount} x={axisWidth - 6} y={y(amount)} dominantBaseline="middle" textAnchor="end">{axisMoney.format(amount)}</text>)}
        </svg>
        <div ref={chart} className="report-chart sales-period-chart" tabIndex={0} aria-label={`Gráfico de ventas por ${monthly ? 'mes' : 'día'}; desliza de lado para ver todos`}>
          <svg viewBox={`0 0 ${width} ${height}`} style={{ width }} aria-hidden="true">
            {ticks.map(amount => <line key={amount} x1={0} x2={width - 12} y1={y(amount)} y2={y(amount)} stroke="var(--color-border)" />)}
            {periods.map((period, index) => {
              const x = (index + .5) * barSpace
              return <g key={index} className="sales-period-bar">
                <title>{fullLabel(index)} · {money.format(period.total)} · {period.cantidad} {period.cantidad === 1 ? 'venta' : 'ventas'}</title>
                {/* Zona transparente para que el detalle aparezca también en los días sin ventas. */}
                <rect x={index * barSpace} y={top} width={barSpace} height={bottom - top} fill="transparent" />
                {period.total > 0 && <path d={barPath(x - barWidth / 2, y(period.total), barWidth, bottom)} />}
                <text x={x} y={bottom + 19} textAnchor="middle">{monthly ? monthShort.format(monthDate(index)) : index + 1}</text>
              </g>
            })}
            <text x={plotWidth / 2} y={bottom + 40} textAnchor="middle">{periodLabel}</text>
          </svg>
        </div>
      </div>
    </figure>
    <div className="daily-sales-totals">
      <h3>Totales por {monthly ? 'mes' : 'día'}</h3>
      {table}
    </div>
  </div>
}

function SalesPeriodSummary({ periods, monthly, today, period }: { periods: PeriodSales[]; monthly: boolean; today: string; period: string }) {
  const summary = summarizeSales(periods)
  const month = monthLong.format(new Date(`${today}T00:00:00Z`))
  const unit = monthly ? (periods.length === 1 ? 'mes' : 'meses') : (periods.length === 1 ? 'día' : 'días')
  return <div className="reports-summary-grid">
    <article className="reports-summary-card">
      <span className="reports-summary-label"><i aria-hidden="true" />Total del {monthly ? 'año' : 'mes'}</span>
      <strong>{money.format(summary.total)}</strong>
      <small>{period}</small>
    </article>
    <article className="reports-summary-card">
      <span className="reports-summary-label"><i aria-hidden="true" />Ventas</span>
      <strong>{summary.cantidad}</strong>
      <small>{summary.cantidad === 1 ? 'venta registrada' : 'ventas registradas'}</small>
    </article>
    <article className="reports-summary-card">
      <span className="reports-summary-label"><i aria-hidden="true" />Promedio por {monthly ? 'mes' : 'día'}</span>
      <strong>{money.format(summary.promedio)}</strong>
      <small>En {periods.length} {unit}</small>
    </article>
    <article className="reports-summary-card">
      <span className="reports-summary-label"><i aria-hidden="true" />Mejor {monthly ? 'mes' : 'día'}</span>
      <strong>{summary.mejor < 0 ? '—' : money.format(periods[summary.mejor]!.total)}</strong>
      <small>{summary.mejor < 0 ? 'Sin ventas' : monthly ? monthLong.format(monthDate(summary.mejor)) : `${summary.mejor + 1} de ${month}`}</small>
    </article>
  </div>
}

export function SalesPeriodReport({ token, monthly, onUnauthorized }: { token: string; monthly: boolean; onUnauthorized: (message: string) => void }) {
  const [today, setToday] = useState(currentSalesDate)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ today: string; revision: number; periods?: PeriodSales[]; error?: string }>()
  // Mensual: top 50 del mes elegido (por defecto el actual); solo los meses del año hasta hoy.
  const year = Number(today.slice(0, 4))
  const currentMonth = Number(today.slice(5, 7))
  const [chosenMonth, setChosenMonth] = useState<number | null>(null)
  const topMonth = Math.min(chosenMonth ?? currentMonth, currentMonth)
  const expired = useCallback(() => onUnauthorized('La sesión ya no es válida.'), [onUnauthorized])

  useEffect(() => {
    const update = () => setToday(currentSalesDate())
    const interval = window.setInterval(update, 30_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const load = monthly ? loadMonthlySales : loadDailySales
    load(token, today, controller.signal).then(periods => {
      if (!controller.signal.aborted) setResult({ today, revision, periods })
    }).catch(error => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) onUnauthorized('La sesión ya no es válida.')
      else setResult({ today, revision, error: error instanceof ApiError ? error.message : 'No se pudo cargar el reporte de ventas.' })
    })
    return () => controller.abort()
  }, [token, today, revision, monthly, onUnauthorized])

  const current = result?.today === today && result.revision === revision ? result : undefined
  const period = monthly ? today.slice(0, 4) : monthName.format(new Date(`${today}T00:00:00Z`))
  const title = monthly ? 'Ventas mensuales' : 'Ventas diarias'

  return <section className="reports-panel sales-period-report" aria-labelledby="sales-period-title" aria-busy={!current}>
    <div className="reports-heading">
      <div className="reports-title">
        <h2 id="sales-period-title">{title}</h2>
        <span className="reports-period">{period}</span>
      </div>
      <RefreshButton label={`Actualizar ${title.toLowerCase()}`} loading={!current} onClick={() => {
        setToday(currentSalesDate())
        setRevision(value => value + 1)
      }} />
    </div>
    {!current && <p role="status">Cargando ventas…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {current?.periods && <>
      <SalesPeriodSummary periods={current.periods} monthly={monthly} today={today} period={period} />
      <SalesPeriodChart periods={current.periods} monthly={monthly} today={today} />
    </>}
    {monthly && <>
      <div className="top-products-month">
        <h3 id="top-products-month-title">50 más vendidos</h3>
        <label className="sr-only" htmlFor="top-products-month">Mes</label>
        <select id="top-products-month" value={topMonth} onChange={event => setChosenMonth(Number(event.target.value))}>
          {Array.from({ length: currentMonth }, (_, index) => <option key={index} value={index + 1}>{monthLong.format(monthDate(index))} {year}</option>)}
        </select>
      </div>
      <TopProducts token={token} query={{ anio: year, mes: topMonth }} top={50} title={`50 más vendidos de ${monthLong.format(monthDate(topMonth - 1))}`} revision={revision} onUnauthorized={expired} />
    </>}
  </section>
}
