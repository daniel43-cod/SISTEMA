export type WhatsAppContact = { etiqueta: string; numero: string; mostrar: string }
export type WhatsAppContacts = { contactos: WhatsAppContact[]; mensaje: string | null }

const numeroValido = /^[1-9][0-9]{7,14}$/

// Enlace que abre el chat de WhatsApp con ese número, con el mensaje ya escrito si hay uno.
export function whatsAppLink(numero: string, mensaje?: string | null): string {
  if (!numeroValido.test(numero)) throw new Error('Número de WhatsApp inválido.')
  const texto = mensaje?.trim()
  return `https://wa.me/${numero}` + (texto ? `?text=${encodeURIComponent(texto)}` : '')
}

// Acepta solo la forma que entrega el backend; cualquier contacto raro se descarta.
export function parseWhatsAppContacts(value: unknown): WhatsAppContacts {
  if (!value || typeof value !== 'object') return { contactos: [], mensaje: null }
  const data = value as Record<string, unknown>
  const contactos = Array.isArray(data.contactos) ? data.contactos.flatMap((row: unknown): WhatsAppContact[] => {
    if (!row || typeof row !== 'object') return []
    const c = row as Record<string, unknown>
    return typeof c.etiqueta === 'string' && c.etiqueta.trim() && typeof c.numero === 'string' && numeroValido.test(c.numero) &&
      typeof c.mostrar === 'string' && c.mostrar.trim()
      ? [{ etiqueta: c.etiqueta.trim(), numero: c.numero, mostrar: c.mostrar.trim() }] : []
  }).slice(0, 5) : []
  const mensaje = typeof data.mensaje === 'string' && data.mensaje.trim() ? data.mensaje.trim() : null
  return { contactos, mensaje }
}
