import { saleEditIssues } from '../src/features/sales/utils/saleEditValidation.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSaleEdit, editingProducts, editingRows, editSaleBody, loadSaleEdit, updateSale } from '../src/features/sales/api/saleEditApi.ts'
import type { SaleEdit } from '../src/features/sales/api/saleEditApi.ts'
import type { SaleProduct } from '../src/features/sales/utils/saleValidation.ts'
const product: SaleProduct = { id_producto: 1, nombre: 'Cola', stock: 0, presentaciones: [{ id_producto_presentacion: 3, presentacion: 'Caja', unidades_equivalentes: 6, precio: 60 }] }
const mixed: SaleProduct = { id_producto: -1, id_surtido: 1, nombre: 'Surtido', stock: 0, componentes: [{ id_producto: 1, nombre: 'Cola', stock: 0 }, { id_producto: 2, nombre: 'Uva', stock: 0 }], presentaciones: [{ id_producto_presentacion: 4, presentacion: 'Bandeja', unidades_equivalentes: 6, precio: 60 }] }
const source: SaleEdit = { idVenta: 7, idCliente: 1, observacion: null, tipoIdentificacionReceptor: null, identificacionReceptor: null, nombreReceptor: null, puedeEditar: true, motivoBloqueo: null,
  detalles: [{ idProducto: 1, idSurtido: null, idProductoPresentacion: 3, cantidad: 1, descuento: 0, unidadesDescontadas: 6, componentes: [] },
    { idProducto: null, idSurtido: 1, idProductoPresentacion: 4, cantidad: 1, descuento: 1, unidadesDescontadas: 6, componentes: [{ id_producto: 1, cantidad: 3 }, { id_producto: 2, cantidad: 3 }] }] }
test('Edición: contrato identifica venta y bloqueo de servidor', () => {
  assert.equal(parseSaleEdit(source, 7).puedeEditar, true)
  assert.equal(parseSaleEdit({ ...source, puedeEditar: false, motivoBloqueo: 'Tiene abonos' }, 7).puedeEditar, false)
  assert.throws(() => parseSaleEdit(source, 8))
  assert.throws(() => parseSaleEdit({ ...source, detalles: [{ ...source.detalles[0], idSurtido: 1 }] }, 7))
})
test('Edición: restaura unidades normales y surtidas sin mutar catálogo', () => {
  const before = structuredClone([product, mixed])
  const adjusted = editingProducts([product, mixed], source.detalles)
  assert.equal(adjusted[0].stock, 9)
  assert.equal(adjusted[1].componentes?.[0].stock, 9)
  assert.equal(adjusted[1].componentes?.[1].stock, 3)
  assert.deepEqual([product, mixed], before)
})
test('Edición: conserva selección por ID de presentación y composición', () => {
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  assert.equal(rows[0].selection?.presentation.id_producto_presentacion, 3)
  assert.deepEqual(rows[1].selection?.componentes, source.detalles[1].componentes)
  assert.throws(() => editingRows([], source.detalles), /ya no está disponible/)
})
test('Edición: cuerpo usa la misma venta y permite cambiar cliente sin pagos', () => {
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  rows[0].selection!.discount = ''
  const body = editSaleBody(source, 2, 'Cambio', rows)
  assert.equal(body.id_cliente, 2)
  assert.equal(body.detalles[0].descuento, 0)
  assert.equal(body.detalles[1].id_producto, null)
  assert.deepEqual(body.detalles[1].componentes, source.detalles[1].componentes)
  assert.ok(!('pago' in body) && !('id_operacion' in body))
})
test('Edición: rechaza cliente vacío, venta vacía, cantidades y composición inválidas', () => {
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  assert.throws(() => editSaleBody(source, 0, '', rows))
  assert.throws(() => editSaleBody(source, 1, '', []))
  rows[0].selection!.quantity = ''
  assert.throws(() => editSaleBody(source, 1, '', rows))
  rows[0].selection!.quantity = '1'; rows[1].selection!.quantity = '2'
  assert.throws(() => editSaleBody(source, 1, '', rows))
})
test('Edición: GET y PUT autenticados conservan el ID de venta', async () => {
  const original = globalThis.fetch
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  const body = editSaleBody(source, 1, '', rows)
  const calls: string[] = []
  globalThis.fetch = (async (url, init) => {
    calls.push(String(url))
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer token')
    if (init?.method === 'PUT') { assert.deepEqual(JSON.parse(init.body as string), body); return new Response(JSON.stringify({ mensaje: 'Venta modificada correctamente.' }), { status: 200 }) }
    return new Response(JSON.stringify(source), { status: 200 })
  }) as typeof fetch
  try {
    assert.equal((await loadSaleEdit(7, 'token')).idVenta, 7)
    await updateSale(7, body, 'token')
    assert.ok(calls[0].endsWith('/Venta/edicion/7') && calls[1].endsWith('/Venta/modificar/7'))
  } finally { globalThis.fetch = original }
})

test('Edición: cantidad cero o vacía identifica el campo exacto de esa línea', () => {
  for (const value of ['0', '', '00', '2147483648']) {
    const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
    rows[0].key = 19; rows[0].selection!.quantity = value
    const issues = saleEditIssues(1, rows)
    assert.equal(issues[0].field, 'quantity-19')
    assert.match(issues[0].message, /mayor a cero/)
  }
})
test('Edición: al corregir la cantidad desaparece su error', () => {
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  rows[0].selection!.quantity = '0'
  assert.equal(saleEditIssues(1, rows).length, 1)
  rows[0].selection!.quantity = '1'
  assert.deepEqual(saleEditIssues(1, rows), [])
})
test('Edición: descuento inválido se asocia a descuento, vacío se toma como cero', () => {
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  rows[0].selection!.discount = '60'
  assert.equal(saleEditIssues(1, rows)[0].field, 'discount-0')
  rows[0].selection!.discount = 'abc'
  assert.equal(saleEditIssues(1, rows)[0].field, 'discount-0')
  rows[0].selection!.discount = ''
  assert.deepEqual(saleEditIssues(1, rows), [])
})
test('Edición: cliente ausente y lista vacía apuntan a sus campos', () => {
  assert.deepEqual(saleEditIssues(0, []).map(e => e.field), ['client', 'products'])
})
test('Edición: composición incompleta dirige a configurar surtido', () => {
  const rows = editingRows(editingProducts([product, mixed], source.detalles), source.detalles)
  rows[1].selection!.quantity = '2'
  assert.equal(saleEditIssues(1, rows)[0].field, 'composition-1')
})