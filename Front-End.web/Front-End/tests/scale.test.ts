import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../src', import.meta.url))
// La escala vive en global.css; el ticket impreso y la imagen de WhatsApp tienen diseño propio.
const exempt = ['styles/global.css', 'features/sales/components/TicketPosDialog.css', 'features/sales/components/WhatsAppReceipt.css']
const files = (dir: string): string[] => readdirSync(dir).flatMap(n => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.css') && !exempt.includes(relative(src, p).replaceAll('\\', '/')) ? [p] : []
})
const css = files(src).map(f => [relative(src, f).replaceAll('\\', '/'), readFileSync(f, 'utf8')] as const)
const offScale = (pattern: RegExp, allowed: (n: number, unit: string) => boolean) => css.flatMap(([name, text]) =>
  [...text.matchAll(pattern)].filter(m => !allowed(parseFloat(m[2]), m[3])).map(m => `${name}: ${m[0]}`))

test('Escala: separaciones (gap) con las variables --space-*', () => {
  // Se permiten 1 px (líneas) y 28 px o más (columnas amplias).
  assert.deepEqual(offScale(/\b((?:row-|column-)?gap):\s*(\d+(?:\.\d+)?)(px)/g, n => n <= 1 || n >= 28), [])
})

test('Escala: tamaños de letra con las variables --font-*', () => {
  // Se permiten solo los números grandes de resumen (32 px o más).
  assert.deepEqual(offScale(/\b(font-size):\s*(\d*\.?\d+)(px|rem)/g, (n, unit) => (unit === 'rem' ? n * 16 : n) >= 32), [])
})

test('Escala: esquinas de controles (8) y tarjetas (12) con variables', () => {
  // Se permiten píldoras y hojas grandes (20 px o más) y esquinas mínimas (5 px o menos).
  assert.deepEqual(offScale(/\b(border-radius):\s*(\d+(?:\.\d+)?)(px)(?=\s*[;}!])/g, n => n <= 5 || n >= 20), [])
})

test('Escala: ninguna pantalla cambia el margen lateral de la página', () => {
  // Las pantallas pueden ajustar arriba/abajo (padding-top, padding-bottom), pero los lados son siempre --page-gutter.
  const layout = ['app/layouts/StaffLayout.css', readFileSync(join(src, 'app/layouts/StaffLayout.css'), 'utf8')] as const
  const found = [...css, layout].flatMap(([name, text]) => [...text.matchAll(/([^{}]*\.staff-content(?::has\([^)]*\))?\s*)\{([^}]*)\}/g)]
    .flatMap(m => [...m[2].matchAll(/(?:^|;)\s*padding\s*:\s*([^;]+)/g)].map(p => p[1].trim().split(/\s+(?![^(]*\))/))
      .filter(parts => { const sides = parts.length === 1 ? parts[0] : parts[1]; return sides !== 'var(--page-gutter)' })
      .map(parts => `${name}: padding ${parts.join(' ')}`)))
  assert.deepEqual(found, [])
})

test('Escala: margen de página y relleno de paneles definidos una sola vez', () => {
  const global = readFileSync(join(src, 'styles/global.css'), 'utf8')
  assert.match(global, /--page-gutter: 16px; --card-padding: 16px;/)
  assert.match(global, /@media \(min-width: 801px\) \{ :root \{ --page-gutter: 24px; --card-padding: 24px; \} \}/)
  const layout = readFileSync(join(src, 'app/layouts/StaffLayout.css'), 'utf8')
  assert.match(layout, /\.staff-content \{ padding: var\(--page-gutter\);/)
})
