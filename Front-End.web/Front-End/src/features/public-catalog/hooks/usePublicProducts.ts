import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { listPublicProducts, listPublicSurtidos, searchPublicProducts } from '../api/publicProductsApi'
import type { PublicProduct, PublicSurtido } from '../types/product'

// Origen de los productos: una marca (con sus surtidos), un texto de búsqueda (solo productos)
// o el apartado "Surtidos" (todos los surtidos, sin productos sueltos).
export type PublicProductsSource = { idMarca: number } | { texto: string } | { surtidos: true }

// append: cada página nueva se agrega a las anteriores ("Ver más productos") en vez de reemplazarlas.
export function usePublicProducts(source: PublicProductsSource, append = false) {
  const idMarca = 'idMarca' in source ? source.idMarca : null
  const texto = 'texto' in source ? source.texto : ''
  const allSurtidos = 'surtidos' in source
  const [items, setItems] = useState<PublicProduct[]>([])
  const [surtidos, setSurtidos] = useState<PublicSurtido[]>([])
  const [pagina, setPagina] = useState(1)
  const [hayMas, setHayMas] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    const more = append && pagina > 1
    async function load() {
      setLoading(true); setError('')
      if (!more) { setItems([]); setSurtidos([]); setHayMas(false) }
      try {
        const [result, mixed] = allSurtidos
          ? [{ productos: [], hayMas: false }, await listPublicSurtidos(null, pagina, controller.signal)]
          : idMarca !== null
          ? await Promise.all([listPublicProducts(idMarca, pagina, controller.signal), listPublicSurtidos(idMarca, pagina, controller.signal)])
          : [await searchPublicProducts(texto, pagina, controller.signal), { surtidos: [], hayMas: false }]
        if (controller.signal.aborted) return
        if (more) {
          // Reintentar la misma página no debe repetir tarjetas.
          setItems(current => [...current, ...result.productos.filter(p => !current.some(c => c.idProducto === p.idProducto))])
          setSurtidos(current => [...current, ...mixed.surtidos.filter(s => !current.some(c => c.idSurtido === s.idSurtido))])
        } else { setItems(result.productos); setSurtidos(mixed.surtidos) }
        setHayMas(result.hayMas || mixed.hayMas)
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(failure instanceof ApiError ? failure.message : 'No se pudieron cargar los productos.')
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [idMarca, texto, allSurtidos, pagina, revision, append])
  return { items, surtidos, pagina, hayMas, loading, error, reload, setPagina }
}
