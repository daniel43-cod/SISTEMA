import test from 'node:test'
import assert from 'node:assert/strict'
import { currentSalesDate, loadDailySales, loadMonthlySales, summarizeSales } from '../src/features/reports/api/salesPeriodApi.ts'

const signal = new AbortController().signal
function mockApi(t: test.TestContext, body: unknown, urls: string[] = []) {
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer tk')
    urls.push(url)
    return new Response(JSON.stringify(body), { status: 200 })
  })
  return urls
}

test('Reportes: fecha del negocio con formato AAAA-MM-DD', () => assert.match(currentSalesDate(), /^\d{4}-\d{2}-\d{2}$/))

test('Reporte diario: una sola consulta y días sin ventas en 0', async t => {
  const urls = mockApi(t, [{ periodo: '2026-12-01', total: 75.25, cantidad: 2 }, { periodo: '2026-12-03', total: 100.55, cantidad: 1 },
    { periodo: '2026-12-08', total: 0.3, cantidad: 2 }])
  assert.deepEqual((await loadDailySales('tk', '2026-12-08', signal)).map(p => p.total), [75.25, 0, 100.55, 0, 0, 0, 0, 0.3])
  assert.deepEqual(urls, ['/api/Venta/totales-periodo?desde=2026-12-01&hasta=2026-12-08&agrupar=dia'])
})

test('Reporte mensual: una sola consulta del año hasta hoy', async t => {
  const urls = mockApi(t, [{ periodo: '2026-01', total: 10, cantidad: 1 }, { periodo: '2026-03', total: 30, cantidad: 3 }])
  assert.deepEqual(await loadMonthlySales('tk', '2026-03-15', signal), [{ total: 10, cantidad: 1 }, { total: 0, cantidad: 0 }, { total: 30, cantidad: 3 }])
  assert.deepEqual(urls, ['/api/Venta/totales-periodo?desde=2026-01-01&hasta=2026-03-15&agrupar=mes'])
})

test('Reportes: sin ventas devuelve todo en 0', async t => {
  mockApi(t, [])
  assert.deepEqual(await loadDailySales('tk', '2026-12-03', signal), Array(3).fill({ total: 0, cantidad: 0 }))
})

for (const [name, body, load] of [
  ['día fuera del mes', [{ periodo: '2026-11-30', total: 5, cantidad: 1 }], loadDailySales],
  ['día posterior a hoy', [{ periodo: '2026-12-09', total: 5, cantidad: 1 }], loadDailySales],
  ['mes de otro año', [{ periodo: '2025-12', total: 5, cantidad: 1 }], loadMonthlySales],
  ['mes posterior al actual', [{ periodo: '2026-12', total: 5, cantidad: 1 }], loadMonthlySales],
] as const)
  test('Reportes: rechaza ' + name, async t => {
    mockApi(t, body)
    await assert.rejects(load('tk', name.includes('mes') ? '2026-11-15' : '2026-12-08', signal), /fuera del período/)
  })

for (const body of [{}, [{ periodo: '2026-12-01', total: 'x', cantidad: 1 }], [{ periodo: '2026-12', total: 1, cantidad: 1 }],
  [{ periodo: '2026-12-01', total: 1, cantidad: 0 }], [{ periodo: '2026-12-01', total: 1, cantidad: 1 }, { periodo: '2026-12-01', total: 2, cantidad: 1 }]])
  test('Reportes: rechaza respuesta inválida ' + JSON.stringify(body), async t => {
    mockApi(t, body)
    await assert.rejects(loadDailySales('tk', '2026-12-08', signal), /formato esperado/)
  })

test('Reportes: resumen con total, ventas, promedio y mejor período', () => {
  assert.deepEqual(summarizeSales([{ total: 0.1, cantidad: 1 }, { total: 0, cantidad: 0 }, { total: 0.2, cantidad: 2 }]),
    { total: 0.3, cantidad: 3, promedio: 0.1, mejor: 2 })
  assert.deepEqual(summarizeSales([{ total: 5, cantidad: 1 }, { total: 5, cantidad: 2 }]), { total: 10, cantidad: 3, promedio: 5, mejor: 0 })
  assert.deepEqual(summarizeSales([{ total: 0, cantidad: 0 }]), { total: 0, cantidad: 0, promedio: 0, mejor: -1 })
  assert.deepEqual(summarizeSales([]), { total: 0, cantidad: 0, promedio: 0, mejor: -1 })
})
