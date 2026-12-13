import type { PublicBrand } from '../types/brand.ts'
import { parseWhatsAppContacts, type WhatsAppContacts } from '../utils/whatsAppContact.ts'
import { requestJson } from '../../../shared/api/httpClient.ts'
import { ApiError } from '../../../shared/api/ApiError.ts'
import type { PublicCategory } from '../types/category.ts'

export async function listPublicCategories(signal?: AbortSignal): Promise<PublicCategory[]> {
  const response = await requestJson('/CatalogoPublico/categorias', { signal })
  if (!Array.isArray(response)) throw new ApiError('El listado de categorías recibido no es válido.')
  const items = response.map((row: unknown): PublicCategory => {
    if (!row || typeof row !== 'object') throw new ApiError('La categoría recibida no es válida.')
    const item = row as Record<string, unknown>
    if (typeof item.idCategoria !== 'number' || !Number.isSafeInteger(item.idCategoria) || item.idCategoria <= 0 ||
        typeof item.nombre !== 'string' || !item.nombre.trim() ||
        (item.urlImagen !== null && typeof item.urlImagen !== 'string'))
      throw new ApiError('La categoría recibida no es válida.')
    if (item.marcas !== undefined && (!Array.isArray(item.marcas) || !item.marcas.every(marca => typeof marca === 'string')))
      throw new ApiError('La categoría recibida no es válida.')
    return { idCategoria: item.idCategoria, nombre: item.nombre, urlImagen: item.urlImagen, marcas: (item.marcas as string[] | undefined) ?? [] }
  })
  if (new Set(items.map(item => item.idCategoria)).size !== items.length)
    throw new ApiError('El listado de categorías recibido no es válido.')
  return items
}

export async function listPublicBrands(idCategoria: number, signal?: AbortSignal): Promise<PublicBrand[]> {
  if (!Number.isSafeInteger(idCategoria) || idCategoria <= 0)
    throw new ApiError('La categoría seleccionada no es válida.', 400)
  let response: unknown
  try {
    response = await requestJson(`/CatalogoPublico/categorias/${idCategoria}/marcas`, { signal })
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 404)
      throw new ApiError('Esta categoría ya no está disponible. Vuelve a las categorías.', 404)
    throw failure
  }
  if (!Array.isArray(response)) throw new ApiError('El listado de marcas recibido no es válido.')
  const items = response.map((row: unknown): PublicBrand => {
    if (!row || typeof row !== 'object') throw new ApiError('La marca recibida no es válida.')
    const item = row as Record<string, unknown>
    if (typeof item.idMarca !== 'number' || !Number.isSafeInteger(item.idMarca) || item.idMarca <= 0 ||
        typeof item.nombre !== 'string' || !item.nombre.trim() ||
        (item.urlImagen !== null && typeof item.urlImagen !== 'string'))
      throw new ApiError('La marca recibida no es válida.')
    // Productos de ejemplo: opcionales; si vienen mal no se muestran, sin dejar de mostrar la marca.
    const productos = Array.isArray(item.productos)
      ? item.productos.filter((nombre): nombre is string => typeof nombre === 'string' && !!nombre.trim()).slice(0, 3)
      : []
    return { idMarca: item.idMarca, nombre: item.nombre, urlImagen: item.urlImagen, productos }
  })
  if (new Set(items.map(item => item.idMarca)).size !== items.length)
    throw new ApiError('El listado de marcas recibido no es válido.')
  return items
}

export async function listAllPublicBrands(categories: readonly PublicCategory[], signal: AbortSignal): Promise<PublicBrand[]> {
  const brands = new Map<number, PublicBrand>()
  for (let start = 0; start < categories.length; start += 6) {
    const groups = await Promise.all(categories.slice(start, start + 6).map(async category => {
      try {
        return await listPublicBrands(category.idCategoria, signal)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return []
        throw error
      }
    }))
    for (const group of groups) {
      for (const brand of group) brands.set(brand.idMarca, brand)
    }
  }
  return [...brands.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-GT') || a.idMarca - b.idMarca)
}

// Números de WhatsApp del negocio para el botón "Escríbenos". Si falla, el catálogo sigue sin el botón.
export async function loadPublicWhatsAppContacts(signal?: AbortSignal): Promise<WhatsAppContacts> {
  return parseWhatsAppContacts(await requestJson('/CatalogoPublico/contactos', { signal }))
}
