import test from 'node:test'
import assert from 'node:assert/strict'
import { parseTopProducts } from '../src/features/reports/api/topProductsApi.ts'

test('Más vendidos: acepta la lista y rechaza datos inválidos o de más', () => {
  const productos = [{ idProducto: 1, nombre: 'A', unidades: 7, monto: 60 }, { idProducto: 3, nombre: 'C', unidades: 4, monto: 20 }]
  assert.deepEqual(parseTopProducts({ desde: '2026-12-01T00:00:00', hasta: '2027-01-01T00:00:00', productos }, 10), productos)
  assert.throws(() => parseTopProducts({ productos }, 1))
  assert.throws(() => parseTopProducts({ productos: [{ ...productos[0], unidades: -1 }] }, 10))
  assert.throws(() => parseTopProducts({ productos: [productos[0], productos[0]] }, 10))
})
