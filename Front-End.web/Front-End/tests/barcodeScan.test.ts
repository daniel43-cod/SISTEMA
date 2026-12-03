import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BARCODE_READER_ERROR, cameraErrorMessage, createReadConfirmer } from '../src/shared/barcode/barcodeScan.ts'

test('Escaneo: acepta el código solo cuando se lee igual dos veces', () => {
  const confirm = createReadConfirmer()
  assert.equal(confirm('7501055300075'), null)
  assert.equal(confirm(null), null)
  assert.equal(confirm(' 7501055300075 '), '7501055300075')
})
test('Escaneo: un código distinto reinicia la cuenta', () => {
  const confirm = createReadConfirmer()
  assert.equal(confirm('111'), null)
  assert.equal(confirm('222'), null)
  assert.equal(confirm('222'), '222')
})
test('Escaneo: ignora lecturas vacías o más largas que el campo', () => {
  const confirm = createReadConfirmer()
  const long = '9'.repeat(101)
  assert.equal(confirm(long), null)
  assert.equal(confirm(long), null)
  assert.equal(confirm('  '), null)
  assert.equal(confirm(undefined), null)
})
test('Escaneo: mensajes claros según el error de la cámara', () => {
  const error = (name: string) => Object.assign(new Error('x'), { name })
  assert.match(cameraErrorMessage(error('NotAllowedError')), /permiso/)
  assert.match(cameraErrorMessage(error('NotFoundError')), /No se encontró una cámara/)
  assert.match(cameraErrorMessage(error('NotReadableError')), /ocupada/)
  assert.match(cameraErrorMessage(error(BARCODE_READER_ERROR)), /lector/)
  assert.equal(cameraErrorMessage('raro'), 'No se pudo abrir la cámara.')
})
test('Escaneo: nginx permite la cámara solo a la app y el lector WebAssembly', () => {
  const conf = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8')
  assert.match(conf, /Permissions-Policy "camera=\(self\), microphone=\(\), geolocation=\(\)"/)
  assert.match(conf, /script-src 'self' 'wasm-unsafe-eval';/)
  assert.doesNotMatch(conf, /script-src[^;]*'unsafe-eval'/)
})
