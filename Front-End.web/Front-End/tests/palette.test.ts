import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../src', import.meta.url))
// Excepciones: la paleta misma, el ticket impreso y la imagen de WhatsApp (diseño propio para imprimir o compartir).
const exempt = ['styles/global.css', 'features/sales/components/TicketPosDialog.css', 'features/sales/components/WhatsAppReceipt.css']
// Colores sueltos permitidos: blanco, morado del rol supervisor y celeste del degradado del inicio de sesión.
const allowed = new Set(['#ffffff', '#eee7ff', '#6d28d9', '#10a6f5'])

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? cssFiles(path) : path.endsWith('.css') ? [path] : []
  })
}

test('Paleta: las pantallas usan variables, no colores escritos a mano', () => {
  const found: string[] = []
  for (const file of cssFiles(src)) {
    const name = relative(src, file).replaceAll('\\', '/')
    if (exempt.includes(name)) continue
    for (const match of readFileSync(file, 'utf8').matchAll(/#[0-9a-fA-F]{6}(?![0-9a-fA-F])/g))
      if (!allowed.has(match[0].toLowerCase())) found.push(`${name}: ${match[0]}`)
  }
  assert.deepEqual(found, [], 'Usa una variable de src/styles/global.css en lugar de estos colores')
})

test('Paleta: ninguna variable se define con su propio valor (el navegador la descarta)', () => {
  const found: string[] = []
  for (const file of cssFiles(src))
    for (const match of readFileSync(file, 'utf8').matchAll(/(--[a-z0-9-]+)\s*:\s*var\(\s*(--[a-z0-9-]+)\s*\)/gi))
      if (match[1] === match[2]) found.push(`${relative(src, file).replaceAll('\\', '/')}: ${match[0]}`)
  assert.deepEqual(found, [])
})

test('Paleta: las pantallas no redefinen los colores de la paleta', () => {
  const found: string[] = []
  for (const file of cssFiles(src)) {
    const name = relative(src, file).replaceAll('\\', '/')
    if (name === 'styles/global.css') continue
    for (const match of readFileSync(file, 'utf8').matchAll(/(--color-(?:primary|accent|success|warning|danger|text|border|bg)[a-z-]*)\s*:/g))
      found.push(`${name}: ${match[1]}`)
  }
  assert.deepEqual(found, [])
})

test('Paleta: azul principal del logo y naranja de acento', () => {
  const css = readFileSync(join(src, 'styles/global.css'), 'utf8')
  assert.match(css, /--color-primary: #1d3f8f;/)
  assert.match(css, /--color-accent: #f59e0b;/)
  // Los nombres anteriores siguen existiendo y apuntan a la paleta.
  for (const old of ['--primary', '--surface', '--text-muted', '--danger', '--color-muted', '--color-error'])
    assert.match(css, new RegExp(`${old}: var\\(--color-`))
})
