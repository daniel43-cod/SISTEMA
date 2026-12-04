import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../src', import.meta.url))
const files = (dir: string, ext: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? files(path, ext) : path.endsWith(ext) ? [path] : []
})
const name = (path: string) => relative(src, path).replaceAll('\\', '/')

test('Botones: no queda el estilo anterior (.button)', () => {
  const found = files(src, '.css').flatMap(f => /(^|[\s,>+~(])\.button(?![\w-])/m.test(readFileSync(f, 'utf8')) ? [name(f)] : [])
  assert.deepEqual(found, [])
  const jsx = files(src, '.tsx').flatMap(f => /className=["{`](?:[^"}`]*\s)?button(?=[\s"`}])/.test(readFileSync(f, 'utf8').replace(/querySelector[^)]*\)/g, '')) ? [name(f)] : [])
  assert.deepEqual(jsx, [])
})

test('Botones: tamaños y estilos del sistema definidos en controls.css', () => {
  const css = readFileSync(join(src, 'shared/ui/controls.css'), 'utf8')
  for (const rule of ['button.btn {', 'button.btn.btn-sm', 'button.btn.btn-lg', 'button.btn.btn-primary', 'button.btn.btn-secondary', 'button.btn.btn-text', 'button.btn.btn-danger', 'button.btn.btn-icon'])
    assert.ok(css.includes(rule), rule)
  assert.match(css, /button\.btn \{[^}]*min-height: 44px/)
  assert.match(css, /button\.btn\.btn-sm \{[^}]*min-height: 36px/)
  assert.match(css, /button\.btn\.btn-lg \{[^}]*min-height: 52px/)
})

test('Controles especiales: ⋮, ×, paginación, + / − y estado con estilo común', () => {
  const css = readFileSync(join(src, 'shared/ui/controls.css'), 'utf8')
  for (const rule of ['button.icon-btn.icon-btn.icon-btn {', 'icon-btn-outline', 'button.stepper-btn.stepper-btn.stepper-btn {', 'button.status-toggle.status-toggle.status-toggle {'])
    assert.ok(css.includes(rule), rule)
  // El display va en una regla de poca fuerza para que las pantallas puedan ocultarlos.
  assert.match(css, /^\.icon-btn, \.stepper-btn \{ display: inline-grid; \}$/m)
  assert.doesNotMatch(css, /button\.(icon-btn|stepper-btn|status-toggle)\.\1\.\1 \{[^}]*display:/)
  const tsx = files(src, '.tsx').map(f => readFileSync(f, 'utf8')).join('\n')
  assert.ok((tsx.match(/\bicon-btn\b/g) ?? []).length >= 40, 'controles de ícono')
  assert.ok((tsx.match(/\bstepper-btn\b/g) ?? []).length >= 12, 'controles de cantidad')
})

test('Botones: el componente usa el estilo principal por defecto y acepta ref', () => {
  const component = readFileSync(join(src, 'shared/ui/Button.tsx'), 'utf8')
  assert.match(component, /variant = 'primary'/)
  assert.match(component, /ComponentPropsWithRef<'button'>/)
})

test('Botones: las exclusiones de .btn no cambian la fuerza de las reglas de pantalla', () => {
  // :not(.btn) suma especificidad y hace que reglas generales le ganen a reglas propias (p. ej. nombres como texto).
  // Se usa :where(:not(.btn)), que excluye sin sumar.
  const found = files(src, '.css').flatMap(f => readFileSync(f, 'utf8').split('\n')
    .filter(l => /:not\(\.btn\)/.test(l.replace(/:where\(:not\(\.btn\)\)/g, ''))).map(l => `${name(f)}: ${l.trim().slice(0, 80)}`))
  assert.deepEqual(found, [])
})

test('Botones: ningún CSS de pantalla queda con selectores cortados', () => {
  // Una línea que empieza por "[atributo])" indica un selector partido por la mitad.
  const broken = files(src, '.css').flatMap(f => readFileSync(f, 'utf8').split('\n').some(l => /^\s*\[[^\]]+\]\)/.test(l)) ? [name(f)] : [])
  assert.deepEqual(broken, [])
})
