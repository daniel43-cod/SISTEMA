import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { currentSalesDate, loadDailySales, loadMonthlySales } from '../api/salesPeriodApi'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
const axisMoney = new Intl.NumberFormat('es-GT', { maximumFractionDigits: 0 })
const monthName = new Intl.DateTimeFormat('es-GT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthShort = new Intl.DateTimeFormat('es-GT', { month: 'short', timeZone: 'UTC' })
const monthLong = new Intl.DateTimeFormat('es-GT', { month: 'long', timeZone: 'UTC' })

function SalesPeriodChart({ totals, monthly }: { totals: number[]; monthly: boolean }) {
  const chart = useRef<HTMLDivElement>(null)
  const [availableWidth, setAvailableWidth] = useState(0)
  useEffect(() => {
    const element = chart.current
    if (!element) return
    const resize = new ResizeObserver(([entry]) => setAvailableWidth(Math.floor(entry.contentRect.width)))
    resize.observe(element)
    return () => resize.disconnect()
  }, [])

  const width = Math.max(availableWidth, 500, 106 + totals.length * (monthly ? 46 : 28))
  const periodLabel = monthly ? 'Mes del año' : 'Día del mes'
  const monthDate = (index: number) => new Date(Date.UTC(2000, index, 1))
  const label = (index: number) => monthly ? monthLong.format(monthDate(index)) : `Día ${index + 1}`
  const left = 94
  const top = 28
  const bottom = 256
  const plotWidth = width - left - 12
  const barSpace = plotWidth / totals.length
  const intervals = Math.max(1, Math.ceil(Math.max(...totals) / 500))
  const step = Math.max(1, Math.ceil(intervals / 8))
  const tickCount = Math.ceil(intervals / step)
  const max = tickCount * step * 500
  const y = (amount: number) => bottom - amount / max * (bottom - top)

  const table = <div className="report-data-scroll" tabIndex={0} role="region" aria-label={`Totales por ${monthly ? 'mes' : 'día'}`}>
    <table>
      <thead><tr><th scope="col">{monthly ? periodLabel : 'Día'}</th><th scope="col">Total vendido</th></tr></thead>
      <tbody>{totals.map((total, index) => <tr key={index}><td>{label(index)}</td><td>{money.format(total)}</td></tr>)}</tbody>
    </table>
  </div>

  return <div className={monthly ? undefined : 'daily-sales-layout'}>
    <div ref={chart} className="report-chart sales-period-chart" tabIndex={0} aria-label={`Gráfico de ventas por ${monthly ? 'mes' : 'día'}`}>
      <svg viewBox={`0 0 ${width} ${bottom + 48}`} style={{ width }} role="img" aria-label={`Total vendido por ${monthly ? 'mes del año' : 'día del mes'}, en quetzales`}>
        <text x={left} y="16">Total vendido (Q)</text>
        {Array.from({ length: tickCount + 1 }, (_, index) => {
          const amount = index * step * 500
          return <g key={amount}>
            <line x1={left} x2={width - 12} y1={y(amount)} y2={y(amount)} stroke="var(--color-border)" />
            <text x={left - 8} y={y(amount)} dominantBaseline="middle" textAnchor="end">{axisMoney.format(amount)}</text>
          </g>
        })}
        {totals.map((total, index) => {
          const x = left + (index + .5) * barSpace
          return <g key={index}>
            <title>{label(index)} · {money.format(total)}</title>
            {total > 0 && <rect x={left + index * barSpace} y={y(total)} width={barSpace} height={bottom - y(total)}
              fill="#a8d3e1" stroke="#48616c" vectorEffect="non-scaling-stroke" />}
            <text x={x} y={bottom + 19} textAnchor="middle">{monthly ? monthShort.format(monthDate(index)) : index + 1}</text>
          </g>
        })}
        <text x={left + plotWidth / 2} y={bottom + 40} textAnchor="middle">{periodLabel}</text>
      </svg>
    </div>
    {monthly ? <details>
      <summary>Ver totales por mes</summary>
      {table}
    </details> : <div className="daily-sales-totals">
      <h3>Totales por día</h3>
      {table}
    </div>}
  </div>
}

export function SalesPeriodReport({ token, monthly, onUnauthorized }: { token: string; monthly: boolean; onUnauthorized: (message: string) => void }) {
  const [today, setToday] = useState(currentSalesDate)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ today: string; revision: number; totals?: number[]; error?: string }>()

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
    load(token, today, controller.signal).then(totals => {
      if (!controller.signal.aborted) setResult({ today, revision, totals })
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
      <h2 id="sales-period-title">{title}</h2>
      <RefreshButton label={`Actualizar ${title.toLowerCase()}`} loading={!current} onClick={() => {
        setToday(currentSalesDate())
        setRevision(value => value + 1)
      }} />
    </div>
    <p>{period}{current?.totals && <> · Total del {monthly ? 'año' : 'mes'} <strong>{money.format(current.totals.reduce((sum, total) => sum + total, 0))}</strong></>}</p>
    {!current && <p role="status">Cargando ventas…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {current?.totals && <SalesPeriodChart totals={current.totals} monthly={monthly} />}
  </section>
}
