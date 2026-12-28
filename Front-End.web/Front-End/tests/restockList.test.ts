import test from 'node:test'
import assert from 'node:assert/strict'
import { restockMessage } from '../src/features/inventory/utils/restockMessage.ts'

test('Lista de compra: cantidad con presentación y productos sin cantidad solo con el nombre', () => {
  const message = restockMessage([
    { nombre: 'Colombina STD Fresa', quantity: '2', presentation: 'Caja' },
    { nombre: 'Bom Bom STD', quantity: '' , presentation: 'Caja' },
    { nombre: 'Agua pura', quantity: '0', presentation: 'Fardo' },
    { nombre: 'Chicle', quantity: '5', presentation: null },
  ], new Date(2026, 11, 28))
  assert.equal(message, '*Lista de compra* (28/12/2026)\n\n• 2 Caja Colombina STD Fresa\n• Bom Bom STD\n• Agua pura\n• 5 Chicle')
})
