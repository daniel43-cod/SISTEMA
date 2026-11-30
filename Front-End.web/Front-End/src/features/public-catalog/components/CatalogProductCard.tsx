import { useState } from 'react'
import type { ReactNode } from 'react'
import type { PublicProduct, PublicPresentation } from '../types/product'
import { CatalogImage } from './CatalogImage'
import { CatalogPresentationPicker, useCatalogMobile } from './CatalogPresentationPicker'
import { catalogPresentations } from '../utils/catalogPresentation'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function CatalogProductCard({ product, renderActions, footer, compactSale = false }: {
  compactSale?: boolean
  footer?: ReactNode | ((selected: PublicPresentation | null, mobile: boolean) => ReactNode)
  product: PublicProduct
  renderActions: (presentation: PublicPresentation, mobile?: boolean) => ReactNode
}) {
  const mobile = useCatalogMobile()
  const [selectedId, setSelectedId] = useState('')
  const visible = catalogPresentations(product.presentaciones, selectedId, mobile)
  const compact = compactSale && mobile
  const selected = product.presentaciones.find(p => String(p.idProductoPresentacion) === selectedId) ?? null
  const renderFooter = typeof footer === 'function' ? footer(selected, mobile) : footer
  if (compact) return <li className="public-category-card sale-catalog-compact-card">
    <CatalogImage key={product.urlImagen} url={product.urlImagen} name={product.nombre} kind="productos" />
    <h2>{product.nombre}</h2>
    <CatalogPresentationPicker name={product.nombre} items={product.presentaciones} value={selectedId} onChange={setSelectedId} showStockBorder />
    {selected && <div className="sale-catalog-compact-quantity">{renderActions(selected, true)}</div>}
    {renderFooter}
  </li>
  return <li className="public-category-card">
    <CatalogImage key={product.urlImagen} url={product.urlImagen} name={product.nombre} kind="productos" />
    <h2>{product.nombre}</h2>
    {mobile && <CatalogPresentationPicker name={product.nombre} items={product.presentaciones} value={selectedId} onChange={setSelectedId} />}
    {mobile && !selected && product.presentaciones[0] && <fieldset className="catalog-presentation-placeholder" disabled aria-label="Elegí una presentación para ingresar la cantidad">{renderActions(product.presentaciones[0], true)}</fieldset>}
    <ul className="public-presentations">
      {visible.map(presentation => <li key={presentation.idProductoPresentacion} className="public-presentation">
        <div className="public-presentation-info">
          <div className="public-presentation-heading">
            <strong>{presentation.nombre}</strong><span>{money.format(presentation.precio)}</span>
          </div>
          <small className={presentation.disponible ? 'public-availability-available' : 'public-availability-unavailable'}>
            {presentation.disponible ? 'Disponible' : 'Agotado'}
          </small>
        </div>
        {renderActions(presentation, mobile)}
      </li>)}
    </ul>
    {renderFooter}
  </li>
}
