import test from 'node:test'
import assert from 'node:assert/strict'
import { createDeliveryZone, listDeliveryZones, parseDeliveryZones, parseZoneMinimum, updateDeliveryZone, validateZone } from '../src/features/orders/api/deliveryZonesApi.ts'

const zone = { idZonaEntrega: 1, nombre: 'Centro', minimoCompra: 100 }
test('Zonas: contrato válido y lista vacía', () => {
  assert.equal(parseDeliveryZones([zone])[0].nombre, 'Centro')
  assert.deepEqual(parseDeliveryZones([]), [])
})
for (const change of [{ idZonaEntrega: 0 }, { nombre: '' }, { nombre: 1 }, { minimoCompra: 0 }, { minimoCompra: -1 }, { minimoCompra: NaN }])
  test('Zonas: rechaza ' + JSON.stringify(change), () => assert.throws(() => parseDeliveryZones([{ ...zone, ...change }])))
test('Zonas: rechaza duplicadas', () => assert.throws(() => parseDeliveryZones([zone, zone])))
test('Zonas: interpreta el mínimo como la API', () => {
  assert.equal(parseZoneMinimum('150'), 150)
  assert.equal(parseZoneMinimum(' 150.5 '), 150.5)
  assert.equal(parseZoneMinimum('Q 75.25'), 75.25)
  assert.equal(parseZoneMinimum('99999999.99'), 99999999.99)
  for (const bad of ['', '0', '0.00', '-5', '10.005', 'abc', '1,000', '100000000'])
    assert.equal(parseZoneMinimum(bad), null, bad)
})
test('Zonas: valida nombre y mínimo antes de enviar', () => {
  assert.deepEqual(validateZone('  Mixco ', '125.50'), { nombre: 'Mixco', minimoCompra: 125.5 })
  assert.deepEqual(validateZone('   ', '10'), { field: 'nombre', message: 'Escribe el nombre de la zona.' })
  assert.equal((validateZone('x'.repeat(101), '10') as { field: string }).field, 'nombre')
  assert.deepEqual(validateZone('Mixco', ''), { field: 'minimoCompra', message: 'Escribe el mínimo de compra.' })
  assert.equal((validateZone('Mixco', '0') as { field: string }).field, 'minimoCompra')
  assert.equal((validateZone('Mixco', 'abc') as { field: string }).field, 'minimoCompra')
})
test('Zonas: consulta, crea y edita con sesión', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer prueba')
    calls.push(options.method + ' ' + url + (options.body ? ' ' + options.body : ''))
    return new Response(JSON.stringify(options.method === 'GET' ? [zone] : { ...zone, nombre: 'Mixco' }), { status: options.method === 'POST' ? 201 : 200 })
  })
  assert.equal((await listDeliveryZones('prueba')).length, 1)
  assert.equal((await createDeliveryZone('prueba', { nombre: 'Mixco', minimoCompra: 150 })).nombre, 'Mixco')
  await updateDeliveryZone('prueba', 1, { nombre: 'Mixco', minimoCompra: 175 })
  assert.deepEqual(calls, ['GET /api/zonas-entrega', 'POST /api/zonas-entrega {"nombre":"Mixco","minimoCompra":150}',
    'PUT /api/zonas-entrega/1 {"nombre":"Mixco","minimoCompra":175}'])
})
test('Zonas: nombre repetido y zona inexistente tienen mensajes claros', async t => {
  let status = 409
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ mensaje: 'x' }), { status }))
  await assert.rejects(createDeliveryZone('prueba', { nombre: 'Centro', minimoCompra: 1 }), /Ya existe una zona/)
  status = 404
  await assert.rejects(updateDeliveryZone('prueba', 9, { nombre: 'Otra', minimoCompra: 1 }), /ya no existe o está inactiva/)
  status = 400
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ mensaje: 'El nombre de la zona es obligatorio.' }), { status: 400 }))
  await assert.rejects(createDeliveryZone('prueba', { nombre: 'x', minimoCompra: 1 }), /El nombre de la zona es obligatorio/)
})
