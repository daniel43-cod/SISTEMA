import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/ApiError'
import { listPublicProducts, listPublicSurtidos, searchPublicProducts } from '../api/publicProductsApi'
import type { PublicProduct, PublicSurtido } from '../types/product'

// Origen de los productos: una marca (con sus surtidos) o un texto de búsqueda (solo productos).
export type PublicProductsSource = { idMarca: number } | { texto: string }

export function usePublicProducts(source: PublicProductsSource) {
  const idMarca = 'idMarca' in source ? source.idMarca : null
  const texto = 'texto' in source ? source.texto : ''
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
    async function load() {
      setLoading(true); setError(''); setItems([]); setSurtidos([]); setHayMas(false)
      try {
        const [result, mixed] = idMarca !== null
          ? await Promise.all([listPublicProducts(idMarca, pagina, controller.signal), listPublicSurtidos(idMarca, pagina, controller.signal)])
          : [await searchPublicProducts(texto, pagina, controller.signal), { surtidos: [], hayMas: false }]
        if (!controller.signal.aborted) { setItems(result.productos); setSurtidos(mixed.surtidos); setHayMas(result.hayMas || mixed.hayMas) }
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(failure instanceof ApiError ? failure.message : 'No se pudieron cargar los productos.')
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [idMarca, texto, pagina, revision])
  return { items, surtidos, pagina, hayMas, loading, error, reload, setPagina }
}
