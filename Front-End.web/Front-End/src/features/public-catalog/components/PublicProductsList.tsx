import { usePublicProducts } from '../hooks/usePublicProducts'
import type { PublicProductsSource } from '../hooks/usePublicProducts'
import { CatalogProductCard } from './CatalogProductCard'
import { MAX_QUANTITY } from '../utils/cart'
import { CatalogSurtidoCard } from './CatalogSurtidoCard'
import type { CartItem } from '../types/product'
import { Button } from '../../../shared/ui/Button'


export function PublicProductsList({ source, cartItems, setQuantity }: {
  source: PublicProductsSource
  cartItems: CartItem[]
  setQuantity: (item: Omit<CartItem, 'cantidad'>, cantidad: number) => void
}) {
  const { items, surtidos, pagina, hayMas, loading, error, reload, setPagina } = usePublicProducts(source)
  return <>
    {loading && <p className="public-catalog-message" role="status">Cargando productos…</p>}
    {!loading && error && <div className="public-catalog-message" role="alert">
      <p>{error}</p><Button variant="secondary" onClick={reload}>Reintentar</Button>
    </div>}
    {!loading && !error && !items.length && !surtidos.length && <p className="public-catalog-message" role="status">
      {'texto' in source && pagina === 1 ? 'No encontramos productos con ese nombre. Prueba con otra palabra.' : 'No hay productos disponibles en esta página.'}
    </p>}
    {!loading && !error && (items.length > 0 || surtidos.length > 0) && <ul className="public-products-grid">
      {surtidos.map(product => <CatalogSurtidoCard key={`surtido-${product.idSurtido}`} product={product} actionLabel="Agregar al carrito"
        initial={cartItems.filter(i => i.idSurtido === product.idSurtido).map(i => ({ idProductoPresentacion: i.idProductoPresentacion, cantidad: i.cantidad,
          unidadesEquivalentes: i.unidadesEquivalentes!, componentes: i.componentes! }))}
        onAdd={selections => {
          if (cartItems.length + selections.filter(s => !cartItems.some(i => i.idProductoPresentacion === s.idProductoPresentacion)).length > 100)
            return 'El pedido admite hasta 100 presentaciones.'
          for (const s of selections) {
            const p = product.presentaciones.find(p => p.idProductoPresentacion === s.idProductoPresentacion)!
            setQuantity({ idProducto: 0, idSurtido: product.idSurtido, idProductoPresentacion: s.idProductoPresentacion, producto: product.nombre,
              presentacion: p.nombre, precio: p.precio, unidadesEquivalentes: s.unidadesEquivalentes, componentes: s.componentes }, s.cantidad)
          }
          return null
        }} />)}
      {items.map(product => <CatalogProductCard key={product.idProducto} product={product} renderActions={(presentation, mobile) => {
        const quantity = cartItems.find(row => row.idProductoPresentacion === presentation.idProductoPresentacion)?.cantidad ?? 0
        const cartItem = { idProducto: product.idProducto, idProductoPresentacion: presentation.idProductoPresentacion,
          producto: product.nombre, presentacion: presentation.nombre, precio: presentation.precio }
        const label = product.nombre + ', ' + presentation.nombre
        return <div className="public-quantity" role="group" aria-label={'Cantidad en carrito de ' + label}>
          <button className="stepper-btn" type="button" aria-label={'Quitar uno: ' + label} disabled={quantity === 0}
            onClick={() => setQuantity(cartItem, quantity - 1)}>−</button>
          {mobile ? <input className="public-catalog-quantity-input" aria-label={'Cantidad de ' + label} inputMode="numeric" value={quantity || ''} disabled={!presentation.disponible} maxLength={3} placeholder="0"
            onChange={event => { const raw = event.target.value; if (/^[0-9]*$/.test(raw) && Number(raw) <= MAX_QUANTITY) setQuantity(cartItem, Number(raw || '0')) }} /> : <output aria-label={'Cantidad de ' + label}>{quantity}</output>}
          <button className="stepper-btn" type="button" aria-label={'Agregar uno: ' + label}
            disabled={!presentation.disponible || quantity >= MAX_QUANTITY}
            onClick={() => setQuantity(cartItem, quantity + 1)}>+</button>
        </div>
      }} />)}
    </ul>}
    <nav className="public-pagination" aria-label="Páginas de productos">
      <Button variant="secondary" disabled={loading || pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
      <span>Página {pagina}</span>
      <Button variant="secondary" disabled={loading || !!error || !hayMas} onClick={() => setPagina(pagina + 1)}>Siguiente</Button>
    </nav>
  </>
}
