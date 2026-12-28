import { useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { Button } from '../../../shared/ui/Button'
import { loadTopProducts } from '../api/topProductsApi'
import type { TopProduct, TopProductsQuery } from '../api/topProductsApi'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
const units = (value: number) => `${value.toLocaleString('es-GT')} ${value === 1 ? 'unidad' : 'unidades'}`

// Ranking por unidades vendidas (incluye los sabores vendidos en surtidos). El primero va destacado
// y cada fila tiene una barra proporcional al más vendido.
export function TopProducts({ token, query, top, title, revision, onUnauthorized }: {
  token: string; query: TopProductsQuery; top: number; title: string; revision: number; onUnauthorized: () => void
}) {
  const key = JSON.stringify(query)
  const [result, setResult] = useState<{ key: string; revision: number; items?: TopProduct[]; error?: string } | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void loadTopProducts(token, JSON.parse(key) as TopProductsQuery, top, controller.signal)
      .then(items => { if (!controller.signal.aborted) setResult({ key, revision, items }) })
      .catch(failure => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onUnauthorized()
        else setResult({ key, revision, error: failure instanceof Error ? failure.message : 'No se pudieron cargar los productos más vendidos.' })
      })
    return () => controller.abort()
  }, [token, key, top, revision, retry, onUnauthorized])
  const current = result?.key === key && result.revision === revision ? result : null
  const max = current?.items?.[0]?.unidades ?? 0
  return <section className="top-products" aria-label={title} aria-busy={!current}>
    <h3>{title}</h3>
    {!current ? <p role="status" className="top-products-status">Cargando productos…</p>
      : current.error ? <div role="alert"><p>{current.error}</p><Button variant="secondary" onClick={() => setRetry(v => v + 1)}>Reintentar</Button></div>
      : !current.items?.length ? <p className="top-products-status">Todavía no hay productos vendidos.</p>
      : <ol className="top-products-list">{current.items.map((item, index) => <li key={item.idProducto} className={index === 0 ? 'is-first' : undefined}>
        <span className="top-products-rank" aria-hidden="true">{index + 1}</span>
        <span className="top-products-name"><strong>{item.nombre}</strong>
          <span className="top-products-bar" aria-hidden="true"><span style={{ width: `${max > 0 ? Math.max(2, item.unidades / max * 100) : 0}%` }} /></span></span>
        <span className="top-products-values"><strong>{units(item.unidades)}</strong><span>{money.format(item.monto)}</span></span>
      </li>)}</ol>}
  </section>
}
