import { salePaymentIssues } from '../src/features/sales/utils/salePaymentValidation.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createOperationId } from '../src/features/sales/utils/operationId.ts'
import { receiptOptions, sendReceipt, validReceiptPhone } from '../src/features/sales/api/comprobantesApi.ts'

const receiptResponse = { idEnvio: '11111111-1111-4111-8111-111111111111', huboFallo: false, mensaje: 'Aceptado', resultado: { idVenta: 12, estado: 'aceptado' } }
test('Comprobante usa el teléfono registrado sin permitir otro destinatario', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, '/api/comprobantes/ventas/12/whatsapp?idEmpresa=3')
    assert.equal(options.body, undefined)
    assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer test')
    return Response.json(receiptResponse)
  })
  await sendReceipt(12, 3, '55551234', '44441234', 'historial', 'test')
})
test('Registro de venta envía el teléfono faltante a la ruta que lo guarda', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, '/api/comprobantes/ventas/12/whatsapp/registro?idEmpresa=3')
    assert.deepEqual(JSON.parse(options.body as string), { telefono: '55551234' })
    return Response.json(receiptResponse)
  })
  await sendReceipt(12, 3, null, '55551234', 'registro', 'test')
})
test('Historial envía teléfono temporal sin editar venta o cliente', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls++; assert.equal(url, '/api/comprobantes/ventas/12/whatsapp/historial?idEmpresa=3')
    assert.deepEqual(JSON.parse(options.body as string), { telefono: '55551234' })
    return Response.json(receiptResponse)
  })
  await sendReceipt(12, 3, null, '55551234', 'historial', 'test'); assert.equal(calls, 1)
})
test('Sin teléfono se valida antes de enviar', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('No debe enviar') })
  await assert.rejects(sendReceipt(12, 3, null, '', 'registro', 'test'), /Ingresa el número de teléfono primero/)
  assert.ok(validReceiptPhone('5555 1234')); assert.ok(validReceiptPhone('+502 5555-1234'))
  assert.equal(validReceiptPhone('no es teléfono'), false)
})
test('Preparar comprobante solo consulta datos sin enviarlo', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, '/api/comprobantes/ventas/12/opciones-whatsapp'); assert.equal(options.method, 'GET')
    return Response.json({ telefono: null, empresas: [{ id: 3, nombre: 'Negocio' }] })
  })
  assert.equal((await receiptOptions(12, 'test')).telefono, null)
})
test('Un fallo de WhatsApp conserva aviso y no se reintenta solo', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ ...receiptResponse, huboFallo: true, mensaje: 'Hubo un fallo. Intenta más tarde.' }) })
  const result = await sendReceipt(12, 3, '55551234', '', 'registro', 'test')
  assert.equal(result.huboFallo, true); assert.equal(calls, 1)
})

test('El identificador de venta funciona sin randomUUID al acceder por HTTP local', () => {
  const source = { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) }
  const ids = Array.from({ length: 100 }, () => createOperationId(source))
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(new Set(ids).size, ids.length)
})

test('El identificador de venta usa randomUUID cuando está disponible', () => {
  const id = globalThis.crypto.randomUUID()
  assert.equal(createOperationId({ getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto), randomUUID: () => id }), id)
})
import { cashCents, saleLineTotal, saleTotals } from '../src/features/sales/utils/saleValidation.ts'
import { filterSaleOptions, saleOptions } from '../src/features/sales/utils/saleSearch.ts'
const product = { id_producto: 1, nombre: 'Bebida', stock: 25, presentaciones: [] }
const unit = { id_producto_presentacion: 1, presentacion: 'Unidad', unidades_equivalentes: 1, precio: 3.35 }
const box = { id_producto_presentacion: 2, presentacion: 'Caja', unidades_equivalentes: 12, precio: 35 }
test('Venta suma en centavos y convierte efectivo con coma decimal', () => {
  assert.equal(saleTotals([{ product, presentation: unit, quantity: '3' }]), 1005)
  assert.equal(cashCents('10,05'), 1005)
  for (const value of ['-1', '1.001', '', 'NaN']) assert.equal(cashCents(value), null)
})
test('Venta acumula inventario compartido entre presentaciones', () => {
  assert.throws(() => saleTotals([{ product, presentation: box, quantity: '2' }, { product, presentation: unit, quantity: '2' }]), /Existencias/)
  assert.equal(saleTotals([{ product, presentation: box, quantity: '2' }, { product, presentation: unit, quantity: '1' }]), 7335)
})
test('Venta rechaza cantidades vacías, fraccionarias y negativas', () => {
  for (const quantity of ['', '0', '-1', '1.5']) assert.throws(() => saleTotals([{ product, presentation: unit, quantity }]))
  assert.throws(() => saleTotals([]))
})

test('La búsqueda ofrece cada presentación del mismo producto con sus IDs originales', () => {
  const products = [{ ...product, nombre: 'Coca Cola', presentaciones: [unit, box] }]
  const options = saleOptions(products)
  assert.deepEqual(options.map(option => option.label), ['Coca Cola · Unidad', 'Coca Cola · Caja'])
  const matches = filterSaleOptions(options, 'coca cola', [])
  assert.equal(matches.length, 2)
  assert.equal(matches[1].product.id_producto, product.id_producto)
  assert.equal(matches[1].presentation.id_producto_presentacion, box.id_producto_presentacion)
  assert.equal(matches[1].presentation.unidades_equivalentes, 12)
})

test('Buscar producto y presentación juntos filtra sin confundir caja y unidad', () => {
  const options = saleOptions([{ ...product, nombre: 'Coca Cola', presentaciones: [unit, box] }])
  assert.deepEqual(filterSaleOptions(options, 'COCA caja', []).map(option => option.presentation.id_producto_presentacion), [box.id_producto_presentacion])
  assert.equal(filterSaleOptions(options, '  ', []).length, 0)
})

test('Otra fila puede usar una presentación distinta sin repetir la ya seleccionada', () => {
  const options = saleOptions([{ ...product, nombre: 'Coca Cola', presentaciones: [unit, box] }])
  assert.deepEqual(filterSaleOptions(options, 'coca', [unit.id_producto_presentacion]).map(option => option.presentation.id_producto_presentacion), [box.id_producto_presentacion])
})

test('El código de barras ofrece las presentaciones del producto encontrado', () => {
  const options = saleOptions([
    { ...product, nombre: 'Coca Cola', presentaciones: [unit, box] },
    { ...product, id_producto: 2, nombre: 'Otro', presentaciones: [{ ...unit, id_producto_presentacion: 3 }] },
  ])
  assert.deepEqual(filterSaleOptions(options, '750000000001', [], 1).map(option => option.presentation.id_producto_presentacion), [1, 2])
})

test('El descuento se aplica una vez por línea y los totales usan centavos', () => {
  const presentation = { ...unit, precio: 120 }
  const line = { product, presentation, quantity: '2', discount: '19.00' }
  assert.equal(saleLineTotal(line), 22100)
  assert.equal(saleTotals([line]), 22100)
  assert.equal(saleTotals([{ product, presentation: unit, quantity: '3', discount: '0,05' }]), 1000)
})

test('Descuentos negativos o de más de dos decimales bloquean el registro', () => {
  for (const discount of ['-1', '0.001', 'NaN', 'Infinity'])
    assert.throws(() => saleTotals([{ product, presentation: unit, quantity: '1', discount }]), /descuento/)
})

test('Un descuento no puede igualar o superar el importe de la línea', () => {
  for (const discount of ['3.35', '3.36'])
    assert.throws(() => saleTotals([{ product, presentation: unit, quantity: '1', discount }]), /descuento/)
})


import { lastSevenSaleDays } from '../src/features/sales/utils/saleDateRange.ts'
test('Últimos 7 días incluye hoy y seis días anteriores según Guatemala', () => {
  assert.deepEqual(lastSevenSaleDays(new Date('2026-10-29T18:00:00Z')), { desde: '2026-10-23', hasta: '2026-10-29' })
  assert.deepEqual(lastSevenSaleDays(new Date('2026-11-01T02:00:00Z')), { desde: '2026-10-25', hasta: '2026-10-31' })
})


import { saleHistoryQuery } from '../src/features/sales/utils/saleHistoryQuery.ts'
test('Ventas combina caja activa o fecha con el usuario seleccionado', () => {
  assert.equal(saleHistoryQuery(1), '/Venta/listar?pagina=1&tamanoPagina=50')
  assert.equal(saleHistoryQuery(1, undefined, 2), '/Venta/caja-activa/usuario/2?pagina=1&tamanoPagina=50')
  const range = { desde: '2026-10-23', hasta: '2026-10-23' }
  assert.equal(saleHistoryQuery(1, range), '/Venta/historial?pagina=1&tamanoPagina=50&desde=2026-10-23&hasta=2026-10-23')
  assert.equal(saleHistoryQuery(2, range, 3), '/Venta/historial?pagina=2&tamanoPagina=50&desde=2026-10-23&hasta=2026-10-23&idUsuario=3')
})


test('El tamaño seleccionado se envía en todos los modos del listado de ventas', () => {
  for (const size of [10, 25, 50]) {
    for (const url of [saleHistoryQuery(1, undefined, undefined, size), saleHistoryQuery(2, undefined, 2, size),
      saleHistoryQuery(1, { desde: '2026-10-23', hasta: '2026-10-23' }, 2, size)])
      assert.equal(new URL(url, 'https://example.test').searchParams.get('tamanoPagina'), String(size))
  }
})


import { loadSalePayments } from '../src/features/sales/api/salePaymentsApi.ts'
test('Historial de pagos consulta por venta con token sin limitar la sesión', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, '/api/Pagos/venta/12')
    assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer test')
    return Response.json([{ idPago: 1, idVenta: 12, fechaPago: '2026-10-29T10:30:00', monto: 50, metodoPago: 'EFECTIVO', observacion: null, usuario: 'Ana', idSesionCaja: 99 }])
  })
  assert.equal((await loadSalePayments(12, 'test'))[0].monto, 50)
})
test('Historial de pagos admite venta sin pagos', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([]))
  assert.deepEqual(await loadSalePayments(12, 'test'), [])
})
test('Historial rechaza pagos que pertenecen a otra venta', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([{ idPago: 1, idVenta: 13, fechaPago: '2026-10-29T10:30:00', monto: 50, metodoPago: 'EFECTIVO', observacion: null, usuario: 'Ana' }]))
  await assert.rejects(loadSalePayments(12, 'test'))
})

import { loadSaleSummary } from '../src/features/sales/api/saleSummaryApi.ts'
test('Resumen de ganancias usa el total del backend y conserva todos los filtros', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const parsed = new URL(url, 'https://example.test')
    assert.equal(parsed.pathname, '/api/Venta/resumen')
    assert.equal(parsed.searchParams.get('idUsuario'), '2')
    assert.equal(parsed.searchParams.get('desde'), '2026-10-23')
    return Response.json({ pagina: 1, tamanoPagina: 10, totalRegistros: 0, hayMas: false, gananciaTotal: 123.45, totalVentas: 500, items: [] })
  })
  const summary = await loadSaleSummary('token', 1, 10, { desde: '2026-10-23', hasta: '2026-10-23' }, 2)
  assert.equal(summary.gananciaTotal, 123.45)
  assert.equal(summary.totalVentas, 500)
})
test('Resumen rechaza una respuesta sin ganancia para evitar importes inválidos', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ pagina: 1, tamanoPagina: 10, totalRegistros: 0, hayMas: false, items: [] }))
  await assert.rejects(loadSaleSummary('token', 1, 10))
})

test('El descuento vacío se toma como cero sin modificar el pago inicial', () => {
  for (const discount of ['', '   ', undefined]) {
    const line = { product, presentation: unit, quantity: '2', discount }
    assert.equal(saleLineTotal(line), Math.round(unit.precio * 100) * 2)
    assert.equal(saleTotals([line]), Math.round(unit.precio * 100) * 2)
  }
  assert.equal(cashCents(''), null)
})
test('Resumen de PC envía cliente, búsqueda y estado junto al responsable y conserva los totales del backend', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const query = new URL(url, 'https://test.invalid').searchParams
    assert.equal(query.get('idCliente'), '9')
    assert.equal(query.get('idUsuario'), '2')
    assert.equal(query.get('buscar'), 'Cliente')
    assert.equal(query.get('estadoPago'), 'pendientes')
    assert.equal(query.get('pagina'), '1')
    return Response.json({ pagina: 1, tamanoPagina: 10, totalRegistros: 0, hayMas: false,
      totalVentas: 0, gananciaTotal: 0, totalPorCobrar: 0, cantidadPendientes: 0, cantidadPagadas: 0,
      clientesCajaActiva: [{ idCliente: 9, nombre: 'Cliente' }], items: [] })
  })
  const summary = await loadSaleSummary('token', 1, 10, undefined, 2, undefined,
    { clientId: 9, search: 'Cliente', status: 'pendientes' })
  assert.equal(summary.totalPorCobrar, 0)
  assert.equal(summary.cantidadPendientes, 0)
  assert.deepEqual(summary.clientesCajaActiva, [{ idCliente: 9, nombre: 'Cliente' }])
})
import { paySale } from '../src/features/sales/api/salesApi.ts'
test('Abono conserva la clave y los datos al repetir la solicitud', async t => {
  const operationId = '11111111-1111-4111-8111-111111111111'
  const requests: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    requests.push(JSON.parse(options.body as string))
    if (requests.length === 1) throw new TypeError('Respuesta perdida')
    return Response.json({ id_pago: 9, id_venta: 12, monto: 100, id_operacion: operationId })
  })
  await assert.rejects(() => paySale(12, 100, 'Abono', 'test', operationId))
  await paySale(12, 100, 'Abono', 'test', operationId)
  assert.deepEqual(requests, [
    { id_operacion: operationId, id_venta: 12, monto: 100, observacion: 'Abono' },
    { id_operacion: operationId, id_venta: 12, monto: 100, observacion: 'Abono' },
  ])
})
test('Abono: monto vacío, cero y formato incorrecto se asocian al campo monto', () => {
  for (const value of ['', '0', '0.00', '-1', 'abc', '1.001']) {
    const issues = salePaymentIssues(value, '', 100)
    assert.ok(issues.amount)
    assert.equal(issues.note, undefined)
  }
})
test('Abono: no permite superar el saldo, sí permite monto exacto y coma decimal', () => {
  assert.match(salePaymentIssues('100.01', '', 100).amount!, /saldo/)
  assert.deepEqual(salePaymentIssues('100', '', 100), {})
  assert.deepEqual(salePaymentIssues('10,50', '', 100), {})
  assert.ok(salePaymentIssues('1', '', 0).amount)
})
test('Abono: observación larga aparece en su propio campo y se limpia al corregir', () => {
  assert.equal(salePaymentIssues('10', 'x'.repeat(101), 100).amount, undefined)
  assert.match(salePaymentIssues('10', 'x'.repeat(101), 100).note!, /100/)
  assert.deepEqual(salePaymentIssues('10', 'x'.repeat(100), 100), {})
  assert.deepEqual(salePaymentIssues('10', '', 100), {})
})