import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteCostNotification, formatCostChange, listCostNotifications, minimumPrice, parseCostNotifications } from '../src/features/cost-notifications/api/costNotificationsApi.ts'

const item = { idNotificacion: 1, idProducto: 2, producto: 'Coca 2.5', idCompra: 45, costoAnterior: 15, costoNuevo: 15.5, costoPromedio: 15.25,
  fecha: '2026-12-03T10:00:00', precios: [{ presentacion: 'Unidad', unidades: 1, precio: 18, bajoCosto: false }], surtidos: ['Gaseosas'] }
test('Avisos de costo: contrato válido y lista vacía', () => {
  assert.equal(parseCostNotifications([item])[0].costoNuevo, 15.5)
  assert.deepEqual(parseCostNotifications([]), [])
})
for (const change of [{ idNotificacion: 0 }, { idCompra: 1.5 }, { costoNuevo: -1 }, { costoPromedio: NaN }, { fecha: 'x' }, { precios: [{}] }, { surtidos: [1] }])
  test('Avisos de costo: rechaza ' + JSON.stringify(change), () => assert.throws(() => parseCostNotifications([{ ...item, ...change }])))
test('Avisos de costo: rechaza duplicados', () => assert.throws(() => parseCostNotifications([item, item])))
test('Avisos de costo: consulta con sesión y elimina solo la versión vista', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer prueba')
    calls.push(options.method + ' ' + url)
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify([item]), { status: 200 })
  })
  assert.equal((await listCostNotifications('prueba')).length, 1)
  await deleteCostNotification('prueba', item)
  assert.deepEqual(calls, ['GET /api/NotificacionesCosto', 'DELETE /api/NotificacionesCosto/1?idCompra=45'])
})
test("Avisos de costo: muestra decimales extra solo si a dos se ven iguales", () => {
  const plain = (v: string) => v.replace(/\s/g, '')
  assert.deepEqual(formatCostChange(15, 15.5).map(plain), ["Q15.00", "Q15.50"])
  assert.deepEqual(formatCostChange(5, 5.004167).map(plain), ["Q5.00", "Q5.0042"])
  assert.deepEqual(formatCostChange(15, 15.006667).map(plain), ["Q15.00", "Q15.01"])
})

test('Avisos de costo: precio mínimo por encima del costo de las unidades', () => {
  assert.equal(minimumPrice(0.923611, 48), 44.34)
  assert.equal(minimumPrice(0.923611, 12), 11.09)
  assert.equal(minimumPrice(1, 40), 40.01)
  assert.equal(minimumPrice(0.5, 3), 1.51)
})
