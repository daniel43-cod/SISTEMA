import test from 'node:test'
import assert from 'node:assert/strict'
import { parseWhatsAppContacts, whatsAppLink } from '../src/features/public-catalog/utils/whatsAppContact.ts'
import { loadPublicWhatsAppContacts } from '../src/features/public-catalog/api/publicCatalogApi.ts'

test('WhatsApp: enlace al chat con el mensaje ya escrito y codificado', () => {
  assert.equal(whatsAppLink('50232643544', 'Hola, vengo del catálogo & tengo una consulta.'),
    'https://wa.me/50232643544?text=Hola%2C%20vengo%20del%20cat%C3%A1logo%20%26%20tengo%20una%20consulta.')
  assert.equal(whatsAppLink('50232643544', null), 'https://wa.me/50232643544')
  assert.equal(whatsAppLink('50232643544', '   '), 'https://wa.me/50232643544')
  assert.throws(() => whatsAppLink('32643544 ', null), /inválido/)
  assert.throws(() => whatsAppLink('javascript:alert(1)', null), /inválido/)
})

test('WhatsApp: solo acepta contactos con la forma del backend', () => {
  const data = parseWhatsAppContacts({ mensaje: '  Hola ', contactos: [
    { etiqueta: 'Ventas', numero: '50232643544', mostrar: '3264 3544' },
    { etiqueta: 'Malo', numero: 'https://otro.sitio', mostrar: 'x' },
    { etiqueta: '', numero: '50255551234', mostrar: '5555 1234' }, null] })
  assert.deepEqual(data, { mensaje: 'Hola', contactos: [{ etiqueta: 'Ventas', numero: '50232643544', mostrar: '3264 3544' }] })
  assert.deepEqual(parseWhatsAppContacts(null), { contactos: [], mensaje: null })
  assert.deepEqual(parseWhatsAppContacts({ contactos: 'x', mensaje: 5 }), { contactos: [], mensaje: null })
})

test('WhatsApp: consulta los contactos sin sesión', async t => {
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    urls.push(url)
    assert.equal((options.headers as Record<string, string> | undefined)?.Authorization, undefined)
    return new Response(JSON.stringify({ contactos: [{ etiqueta: 'Ventas', numero: '50232643544', mostrar: '3264 3544' }], mensaje: null }), { status: 200 })
  })
  const data = await loadPublicWhatsAppContacts(new AbortController().signal)
  assert.equal(data.contactos.length, 1)
  assert.deepEqual(urls, ['/api/CatalogoPublico/contactos'])
})
