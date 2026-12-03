import { Activity, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../features/auth'
import { PresentationsPage } from '../../features/presentations'
import { CreateCategoryPage } from '../../features/categories'
import { BrandsPage } from '../../features/brands'
import { CreateProductPage } from '../../features/products'
import { ProductListPage } from '../../features/products/pages/ProductListPage'
import './ProductsPage.css'

export type ProductEditRequest = { productId: number; key: number }

export function ProductsPage({ editRequest, onEditClosed }: { editRequest?: ProductEditRequest | null; onEditClosed?: () => void } = {}) {
  const { session } = useAuth()
  //formulario inicial
  const [section, setSection] = useState<'presentations' | 'categories' | 'brands' | 'products'>('products')
  useEffect(() => { if (editRequest) setSection('products') }, [editRequest])
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => { content.current?.scrollTo({ top: 0 }) }, [section])
  if (!session) return null
  const canCreate = session.user.role === 'ADMINISTRADOR'
  const showCategories = canCreate && section === 'categories'

  return <div className="products-workspace">
    {canCreate && <nav className="products-sections" aria-label="Catálogos de productos">
       <button type="button" aria-current={section === "products" ? "page" : undefined}
        onClick={() => setSection("products")}>Productos</button>
     <button type="button" aria-current={section === "brands" ? "page" : undefined}
        onClick={() => setSection("brands")}>Marcas</button>
      <button type="button" aria-current={showCategories ? 'page' : undefined}
        onClick={() => setSection('categories')}>Categorías</button>
     
          <button type="button" aria-current={section === 'presentations' ? 'page' : undefined}
        onClick={() => setSection('presentations')}>Presentaciones</button>
     
    </nav>}
    {/* Productos reúne el listado y la creación en una sola pantalla. */}
    <div ref={content} className="products-section-content" role="region" aria-label="Contenido de productos" tabIndex={0}>
    {canCreate && <Activity mode={section === 'products' ? 'visible' : 'hidden'}><CreateProductPage /></Activity>}
    {canCreate && <Activity mode={section === 'brands' ? 'visible' : 'hidden'}><BrandsPage /></Activity>}
    {canCreate && <Activity mode={showCategories ? 'visible' : 'hidden'}><CreateCategoryPage /></Activity>}
    <Activity mode={section === 'presentations' || !canCreate ? 'visible' : 'hidden'}><PresentationsPage /></Activity>
    </div>
    {canCreate && editRequest && <ProductListPage key={editRequest.key} editProductId={editRequest.productId} onEditClosed={onEditClosed} />}
  </div>
}



