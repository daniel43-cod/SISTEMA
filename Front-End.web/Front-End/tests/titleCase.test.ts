import test from 'node:test'
import assert from 'node:assert/strict'
import { titleCase } from '../src/shared/text/titleCase.ts'

test('Nombres en tipo oración, con acentos y ñ', () => {
  assert.equal(titleCase('DANY JAVIER'), 'Dany Javier')
  assert.equal(titleCase('fredy oliverio'), 'Fredy Oliverio')
  assert.equal(titleCase('ÁNGEL ñuñez'), 'Ángel Ñuñez')
  assert.equal(titleCase(''), '')
})
