import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteStockNotification, describeStock, listStockNotifications, parseStockNotifications } from '../src/features/cost-notifications/api/stockNotificationsApi.ts'

const item = { idNotificacion: 1, idProducto: 2, producto: 'Coca 2.5', stock: 3, stockMinimo: 5, agotado: false, version: 4, fecha: '2026-12-08T10:00:00' }
test('Avisos de stock: contrato válido y lista vacía', () => {
  assert.equal(parseStockNotifications([item])[0].stock, 3)
  assert.equal(parseStockNotifications([{ ...item, stock: 0, agotado: true }])[0].agotado, true)
  assert.equal(parseStockNotifications([{ ...item, stock: 5 }])[0].stock, 5)
  assert.deepEqual(parseStockNotifications([]), [])
})
for (const change of [{ idNotificacion: 0 }, { version: 0 }, { stock: -1 }, { stock: 1.5 }, { stock: 6 }, { agotado: true },
  { stock: 0, agotado: false }, { producto: 1 }, { fecha: 'x' }])
  test('Avisos de stock: rechaza ' + JSON.stringify(change), () => assert.throws(() => parseStockNotifications([{ ...item, ...change }])))
test('Avisos de stock: rechaza duplicados', () => assert.throws(() => parseStockNotifications([item, item])))
test('Avisos de stock: describe existencia y mínimo', () => {
  assert.equal(describeStock(item), 'Quedan 3 unidades; mínimo 5 unidades.')
  assert.equal(describeStock({ stock: 1, stockMinimo: 1, agotado: false }), 'Queda 1 unidad; mínimo 1 unidad.')
  assert.equal(describeStock({ stock: 0, stockMinimo: 5, agotado: true }), 'Sin existencias; mínimo 5 unidades.')
})
test('Avisos de stock: consulta con sesión y elimina solo la versión vista', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer prueba')
    calls.push(options.method + ' ' + url)
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify([item]), { status: 200 })
  })
  assert.equal((await listStockNotifications('prueba')).length, 1)
  await deleteStockNotification('prueba', item)
  assert.deepEqual(calls, ['GET /api/NotificacionesStock', 'DELETE /api/NotificacionesStock/1?version=4'])
})
