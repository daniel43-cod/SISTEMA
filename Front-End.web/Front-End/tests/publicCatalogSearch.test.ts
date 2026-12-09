import test from 'node:test'
import assert from 'node:assert/strict'
import { searchPublicProducts } from '../src/features/public-catalog/api/publicProductsApi.ts'
import { listPublicCategories } from '../src/features/public-catalog/api/publicCatalogApi.ts'

const signal = new AbortController().signal
const product = { idProducto: 7, nombre: 'Pasta Capri', urlImagen: null,
  presentaciones: [{ idProductoPresentacion: 70, nombre: 'Fardo', precio: 105, disponible: true }] }

test('Buscador: normaliza el texto, consulta sin sesión y devuelve la página', async t => {
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    urls.push(url)
    assert.equal((options.headers as Record<string, string> | undefined)?.Authorization, undefined)
    return new Response(JSON.stringify({ pagina: 2, tamanoPagina: 24, hayMas: false, productos: [product] }), { status: 200 })
  })
  const page = await searchPublicProducts('  pasta   capri ', 2, signal)
  assert.deepEqual(page.productos, [product])
  assert.deepEqual(urls, ['/api/CatalogoPublico/productos/buscar?texto=pasta+capri&pagina=2&tamanoPagina=24'])
})

test('Buscador: no consulta con menos de 2 letras ni con más de 100', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{}'))
  await assert.rejects(searchPublicProducts(' a ', 1, signal), /al menos 2 letras/)
  await assert.rejects(searchPublicProducts('x'.repeat(101), 1, signal), /al menos 2 letras/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('Buscador: rechaza respuestas con otra página o productos inválidos', async t => {
  for (const body of [{ pagina: 1, tamanoPagina: 24, hayMas: false, productos: [product] },
    { pagina: 2, tamanoPagina: 24, hayMas: false, productos: [{ ...product, presentaciones: [] }] }]) {
    t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body), { status: 200 }))
    await assert.rejects(searchPublicProducts('pasta', 2, signal), /no es válido/)
    t.mock.restoreAll()
  }
})

test('Categorías: incluyen sus marcas; sin el campo quedan vacías y con datos inválidos se rechazan', async t => {
  const category = { idCategoria: 1, nombre: 'Abarrotes', urlImagen: null }
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify([{ ...category, marcas: ['Capri', 'Ina'] }, { ...category, idCategoria: 2 }]), { status: 200 }))
  assert.deepEqual((await listPublicCategories(signal)).map(c => c.marcas), [['Capri', 'Ina'], []])
  t.mock.restoreAll()
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify([{ ...category, marcas: [1] }]), { status: 200 }))
  await assert.rejects(listPublicCategories(signal), /no es válida/)
})
