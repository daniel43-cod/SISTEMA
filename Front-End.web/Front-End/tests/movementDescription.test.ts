import test from 'node:test'
import assert from 'node:assert/strict'
import { movementDescription } from '../src/features/cash/utils/movementDescription.ts'

test('Caja: no repite las descripciones automáticas de ventas y compras', () => {
  for (const text of ['Pago de venta #12', 'Abono de venta #3', 'Pago de compra #9', 'Abono de compra #105'])
    assert.equal(movementDescription(text), null, text)
})
test('Caja: el gasto muestra solo en qué se gastó', () => {
  assert.equal(movementDescription('Gasto registrado: Pago de luz'), 'Pago de luz')
  assert.equal(movementDescription('Gasto registrado: '), null)
})
test('Caja: otras descripciones se conservan y las vacías no se muestran', () => {
  assert.equal(movementDescription('Ajuste por faltante'), 'Ajuste por faltante')
  assert.equal(movementDescription('Pago de venta #12 parcial'), 'Pago de venta #12 parcial')
  assert.equal(movementDescription(null), null)
  assert.equal(movementDescription('  '), null)
})
