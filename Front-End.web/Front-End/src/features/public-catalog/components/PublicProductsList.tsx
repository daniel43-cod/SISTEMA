import { useState } from 'react'
import { usePublicProducts } from '../hooks/usePublicProducts'
import type { PublicProductsSource } from '../hooks/usePublicProducts'
import { CatalogProductCard } from './CatalogProductCard'
import { MAX_QUANTITY } from '../utils/cart'
import { CatalogSurtidoCard } from './CatalogSurtidoCard'
import type { CartItem, PublicProduct } from '../types/product'
import { Button } from '../../../shared/ui/Button'

type CartActions = {
  cartItems: CartItem[]
  setQuantity: (item: Omit<CartItem, 'cantidad'>, cantidad: number) => void
}

function PublicProductOrderCard({ product, cartItems, setQuantity }: CartActions & { product: PublicProduct }) {
  const [draft, setDraft] = useState<Record<number, number>>({})
  const [message, setMessage] = useState('')
  const quantityInCart = (id: number) => cartItems.find(item => item.idProductoPresentacion === id)?.cantidad ?? 0
  function changeQuantity(id: number, quantity: number) {
    setMessage('')
    setDraft(current => ({ ...current, [id]: quantity }))
  }

  return <CatalogProductCard product={product} renderActions={(presentation, mobile) => {
    const id = presentation.idProductoPresentacion
    const remaining = MAX_QUANTITY - quantityInCart(id)
    const quantity = Math.min(draft[id] ?? 0, remaining)
    const label = product.nombre + ', ' + presentation.nombre

    return <div className="public-quantity" role="group" aria-label={'Cantidad de ' + label}>
      <button className="stepper-btn" type="button" aria-label={'Reducir cantidad: ' + label} disabled={!presentation.disponible || quantity === 0}
        onClick={() => changeQuantity(id, quantity - 1)}>−</button>
      {mobile ? <input className="public-catalog-quantity-input" aria-label={'Cantidad de ' + label} inputMode="numeric" value={quantity || ''}
        disabled={!presentation.disponible || remaining === 0} maxLength={3} placeholder="0"
        onChange={event => {
          const raw = event.target.value
          if (/^[0-9]*$/.test(raw) && Number(raw) <= remaining) changeQuantity(id, Number(raw))
        }} /> : <output aria-label={'Cantidad de ' + label}>{quantity}</output>}
      <button className="stepper-btn" type="button" aria-label={'Aumentar cantidad: ' + label}
        disabled={!presentation.disponible || quantity >= remaining}
        onClick={() => changeQuantity(id, quantity + 1)}>+</button>
    </div>
  }} footer={(selected, mobile) => {
    const entries = (mobile ? (selected ? [selected] : []) : product.presentaciones)
      .filter(presentation => presentation.disponible)
      .map(presentation => {
        const id = presentation.idProductoPresentacion
        const inCart = quantityInCart(id)
        return { presentation, inCart, quantity: Math.min(draft[id] ?? 0, MAX_QUANTITY - inCart) }
      })
      .filter(entry => entry.quantity > 0)

    return <div className="public-product-add">
      <Button block disabled={!entries.length} onClick={() => {
        if (cartItems.length + entries.filter(entry => entry.inCart === 0).length > 100) {
          setMessage('El pedido admite hasta 100 presentaciones.')
          return
        }
        for (const { presentation, inCart, quantity } of entries) {
          setQuantity({ idProducto: product.idProducto, idProductoPresentacion: presentation.idProductoPresentacion,
            producto: product.nombre, presentacion: presentation.nombre, precio: presentation.precio,
            urlImagen: product.urlImagen ?? undefined }, inCart + quantity)
        }
        setDraft(current => {
          const next = { ...current }
          for (const { presentation } of entries) delete next[presentation.idProductoPresentacion]
          return next
        })
        setMessage('')
      }}>Agregar al carrito</Button>
      {message && <p role="alert">{message}</p>}
    </div>
  }} />
}

export function PublicProductsList({ source, cartItems, setQuantity }: {
  source: PublicProductsSource
} & CartActions) {
  const { items, surtidos, pagina, hayMas, loading, error, reload, setPagina } = usePublicProducts(source, true)
  // Las páginas se acumulan: después de la primera, cargar más no oculta lo que ya se ve.
  const first = pagina === 1
  const shown = items.length > 0 || surtidos.length > 0
  return <>
    {loading && first && <p className="public-catalog-message" role="status">Cargando productos…</p>}
    {!loading && error && first && <div className="public-catalog-message" role="alert">
      <p>{error}</p><Button variant="secondary" onClick={reload}>Reintentar</Button>
    </div>}
    {!loading && !error && !shown && <p className="public-catalog-message" role="status">
      {'texto' in source ? 'No encontramos productos con ese nombre. Prueba con otra palabra.' : 'No hay productos disponibles.'}
    </p>}
    {shown && !(loading && first) && <ul className="public-products-grid">
      {surtidos.map(product => <CatalogSurtidoCard key={`surtido-${product.idSurtido}`} product={product} actionLabel="Agregar al carrito" quantitySteppers
        initial={cartItems.filter(i => i.idSurtido === product.idSurtido).map(i => ({ idProductoPresentacion: i.idProductoPresentacion, cantidad: i.cantidad,
          unidadesEquivalentes: i.unidadesEquivalentes!, componentes: i.componentes! }))}
        onAdd={selections => {
          if (cartItems.length + selections.filter(s => !cartItems.some(i => i.idProductoPresentacion === s.idProductoPresentacion)).length > 100)
            return 'El pedido admite hasta 100 presentaciones.'
          for (const s of selections) {
            const p = product.presentaciones.find(p => p.idProductoPresentacion === s.idProductoPresentacion)!
            setQuantity({ idProducto: 0, idSurtido: product.idSurtido, idProductoPresentacion: s.idProductoPresentacion, producto: product.nombre,
              presentacion: p.nombre, precio: p.precio, urlImagen: product.urlImagen ?? undefined,
              unidadesEquivalentes: s.unidadesEquivalentes, componentes: s.componentes }, s.cantidad)
          }
          return null
        }} />)}
      {items.map(product => <PublicProductOrderCard key={product.idProducto} product={product}
        cartItems={cartItems} setQuantity={setQuantity} />)}
    </ul>}
    {!first && error && <div className="public-catalog-message" role="alert">
      <p>{error}</p><Button variant="secondary" onClick={reload}>Reintentar</Button>
    </div>}
    {shown && hayMas && !error && <div className="public-load-more">
      <Button variant="primary" size="lg" block loading={loading} onClick={() => setPagina(pagina + 1)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        {loading ? 'Cargando productos…' : 'Ver más productos'}
      </Button>
    </div>}
  </>
}
