import { useState } from 'react'
import { usePublicProducts } from '../hooks/usePublicProducts'
import type { PublicProductsSource } from '../hooks/usePublicProducts'
import { CatalogImage } from './CatalogImage'
import { MAX_QUANTITY } from '../utils/cart'
import { CatalogSurtidoCard } from './CatalogSurtidoCard'
import type { CartItem, PublicProduct } from '../types/product'
import { Button } from '../../../shared/ui/Button'

// Límite de presentaciones distintas en un pedido.
const MAX_CART_LINES = 100
const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })

type CartActions = {
  cartItems: CartItem[]
  setQuantity: (item: Omit<CartItem, 'cantidad'>, cantidad: number) => void
}

// Tarjeta del producto: marca, nombre, botones con las presentaciones, precio de la elegida y la cantidad.
// + y − cambian el carrito de inmediato (sin botón "Agregar al carrito"); el número es lo que ya hay en el carrito.
function PublicProductOrderCard({ product, cartItems, setQuantity }: CartActions & { product: PublicProduct }) {
  const [message, setMessage] = useState('')
  // Empieza en la primera presentación disponible (o la primera, si todas están agotadas).
  const [selectedId, setSelectedId] = useState(() =>
    (product.presentaciones.find(p => p.disponible) ?? product.presentaciones[0]).idProductoPresentacion)
  const presentation = product.presentaciones.find(p => p.idProductoPresentacion === selectedId) ?? product.presentaciones[0]
  const quantityInCart = (id: number) => cartItems.find(item => item.idProductoPresentacion === id)?.cantidad ?? 0
  const quantity = quantityInCart(presentation.idProductoPresentacion)
  const label = product.nombre + ', ' + presentation.nombre

  function changeQuantity(next: number) {
    if (next > 0 && quantity === 0 && cartItems.length >= MAX_CART_LINES) {
      setMessage('El pedido admite hasta 100 presentaciones.')
      return
    }
    setMessage('')
    setQuantity({ idProducto: product.idProducto, idProductoPresentacion: presentation.idProductoPresentacion,
      producto: product.nombre, presentacion: presentation.nombre, precio: presentation.precio,
      urlImagen: product.urlImagen ?? undefined }, next)
  }

  return <li className="public-category-card public-product-card">
    <CatalogImage key={product.urlImagen} url={product.urlImagen} name={product.nombre} kind="productos" />
    <div className="public-product-body">
      {product.marca && <p className="public-product-brand">{product.marca}</p>}
      <h2>{product.nombre}</h2>
      {product.presentaciones.length > 1 && <div className="public-product-options" role="group" aria-label={'Presentaciones de ' + product.nombre}>
        {product.presentaciones.map(option => {
          const inCart = quantityInCart(option.idProductoPresentacion)
          return <button key={option.idProductoPresentacion} type="button"
            aria-pressed={option.idProductoPresentacion === presentation.idProductoPresentacion}
            className={option.disponible ? undefined : 'is-unavailable'}
            aria-label={option.nombre + (option.disponible ? '' : ', agotado') + (inCart ? `, ${inCart} en el carrito` : '')}
            title={option.nombre} onClick={() => { setSelectedId(option.idProductoPresentacion); setMessage('') }}>
            <span className="public-product-option-name">{option.nombre}</span>{inCart > 0 && <span className="public-product-option-count" aria-hidden="true">{inCart}</span>}
          </button>
        })}
      </div>}
      <div className="public-product-price">
        <span>{presentation.nombre}</span>
        <strong>{money.format(presentation.precio)}</strong>
      </div>
      {!presentation.disponible && <p className="public-product-unavailable">Agotado</p>}
      {/* Agotado: se puede bajar o quitar lo que ya estaba en el carrito, pero no aumentar. */}
      <div className="public-product-stepper" role="group" aria-label={'Cantidad de ' + label}>
        <button type="button" className="public-product-minus" aria-label={'Quitar uno: ' + label} disabled={quantity === 0}
          onClick={() => changeQuantity(quantity - 1)}>−</button>
        <input aria-label={'Cantidad en el carrito de ' + label} inputMode="numeric" maxLength={3} placeholder="0"
          value={quantity || ''} disabled={!presentation.disponible && quantity === 0}
          onChange={event => {
            const raw = event.target.value
            const next = Number(raw)
            if (/^[0-9]*$/.test(raw) && next <= MAX_QUANTITY && (presentation.disponible || next <= quantity)) changeQuantity(next)
          }} />
        <button type="button" className="public-product-plus" aria-label={'Agregar uno: ' + label}
          disabled={!presentation.disponible || quantity >= MAX_QUANTITY} onClick={() => changeQuantity(quantity + 1)}>+</button>
      </div>
      {message && <p className="public-product-message" role="alert">{message}</p>}
    </div>
  </li>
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
      {'texto' in source ? 'No encontramos productos con ese nombre. Prueba con otra palabra.'
        : 'surtidos' in source ? 'Por ahora no hay surtidos disponibles.' : 'No hay productos disponibles.'}
    </p>}
    {shown && !(loading && first) && <ul className="public-products-grid">
      {surtidos.map(product => <CatalogSurtidoCard key={`surtido-${product.idSurtido}`} product={product} actionLabel="Agregar al carrito" quantitySteppers
        presentationButtons inCart={id => cartItems.find(i => i.idProductoPresentacion === id)?.cantidad ?? 0}
        onAdd={selections => {
          if (cartItems.length + selections.filter(s => !cartItems.some(i => i.idProductoPresentacion === s.idProductoPresentacion)).length > 100)
            return 'El pedido admite hasta 100 presentaciones.'
          for (const s of selections) {
            const p = product.presentaciones.find(p => p.idProductoPresentacion === s.idProductoPresentacion)!
            // Se suma a lo que ya había en el carrito (cantidad y unidades de cada producto), porque la tarjeta
            // queda limpia después de agregar.
            const existing = cartItems.find(i => i.idProductoPresentacion === s.idProductoPresentacion)
            const cantidad = (existing?.cantidad ?? 0) + s.cantidad
            if (cantidad > MAX_QUANTITY) return `Puedes pedir hasta ${MAX_QUANTITY} de ${p.nombre}.`
            const componentes = (existing?.componentes ?? []).map(c => ({ ...c }))
            for (const c of s.componentes) {
              const same = componentes.find(x => x.idProducto === c.idProducto)
              if (same) same.cantidad += c.cantidad
              else componentes.push({ ...c })
            }
            setQuantity({ idProducto: 0, idSurtido: product.idSurtido, idProductoPresentacion: s.idProductoPresentacion, producto: product.nombre,
              presentacion: p.nombre, precio: p.precio, urlImagen: product.urlImagen ?? undefined,
              unidadesEquivalentes: s.unidadesEquivalentes, componentes }, cantidad)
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
