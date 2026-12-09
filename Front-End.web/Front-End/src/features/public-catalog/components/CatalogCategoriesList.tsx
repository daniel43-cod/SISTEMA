import type { PublicCategory } from '../types/category'
import { CatalogImage } from './CatalogImage'

// Muestra hasta 4 marcas y resume el resto ("y 3 más").
function brandSummary(marcas: string[]) {
  if (!marcas.length) return ''
  const visibles = marcas.slice(0, 4).join(' · ')
  return marcas.length > 4 ? `${visibles} y ${marcas.length - 4} más` : visibles
}

export function CatalogCategoriesList({ items, onSelect }: {
  items: PublicCategory[]; onSelect: (category: PublicCategory) => void
}) {
  return <ul className="public-categories-grid">
    {items.map(category => <li key={category.idCategoria} className="public-category-card">
      <button type="button" className="public-category-select" onClick={() => onSelect(category)}>
        <CatalogImage key={category.urlImagen} url={category.urlImagen} name={category.nombre} kind="categorias" />
        <h2>{category.nombre}</h2>
        {category.marcas.length > 0 && <p className="public-category-brands">{brandSummary(category.marcas)}</p>}
      </button>
    </li>)}
  </ul>
}
