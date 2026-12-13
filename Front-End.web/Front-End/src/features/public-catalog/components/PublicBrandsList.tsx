import type { PublicBrand } from '../types/brand'
import type { PublicCategory } from '../types/category'
import { usePublicBrands } from '../hooks/usePublicBrands'
import { CatalogImage } from './CatalogImage'
import { Button } from '../../../shared/ui/Button'

export function PublicBrandsList({ source, onSelect }: { source: number | readonly PublicCategory[]; onSelect: (brand: PublicBrand) => void }) {
  const { items, loading, error, reload } = usePublicBrands(source)
  if (loading) return <p className="public-catalog-message" role="status">Cargando marcas…</p>
  if (error) return <div className="public-catalog-message" role="alert">
    <p>{error}</p><Button variant="secondary" onClick={reload}>Reintentar</Button>
  </div>
  if (!items.length) return <p className="public-catalog-message" role="status">
    {typeof source === 'number' ? 'Por ahora no hay marcas disponibles en esta categoría.' : 'Por ahora no hay marcas disponibles.'}
  </p>
  return <ul className="public-categories-grid" aria-label="Marcas disponibles">
    {items.map(brand => <li key={brand.idMarca} className="public-category-card">
      <button type="button" className="public-category-select" onClick={() => onSelect(brand)}><CatalogImage key={brand.urlImagen} url={brand.urlImagen} name={brand.nombre} kind="marcas" />
      <h2>{brand.nombre}</h2>
      {!!brand.productos?.length && <ul className="public-brand-products">
        {brand.productos.map((nombre, index) => <li key={index}>{nombre}</li>)}
      </ul>}</button>
    </li>)}
  </ul>
}
