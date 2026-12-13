import { useState } from 'react'
import { PublicCheckoutForm } from './PublicCheckoutForm'
import type { CartItem } from '../types/product'
import { MAX_QUANTITY } from '../utils/cart'
import { Button } from '../../../shared/ui/Button'
import { CatalogImage } from './CatalogImage'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function PublicCart({ items, total, count, storageError, setQuantity, clear, onBusy, onAddMore }: {
  items: CartItem[]
  total: number
  count: number
  storageError: string
  setQuantity: (item: Omit<CartItem, 'cantidad'>, cantidad: number) => void
  onBusy?: (value: boolean) => void
  // "Agregar más productos": cierra el carrito y lleva a las categorías.
  onAddMore?: () => void
  clear: () => void
}) {
  const [checkout, setCheckout] = useState(false)
  const [success, setSuccess] = useState<{ idPedido: number; total: number } | null>(null)
  return <section className="public-cart" aria-labelledby="public-cart-title">
    <header className="public-cart-header">
      <div className="public-cart-header-icon" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 3h2l2.4 12h11.2L21 7H6" /><circle cx="9" cy="20" r="1" /><circle cx="18" cy="20" r="1" />
        </svg>
      </div>
      <div>
        <div className="public-cart-heading">
          <h2 id="public-cart-title">Tu carrito</h2>
          <span>{count} {count === 1 ? 'artículo' : 'artículos'} · {items.length} {items.length === 1 ? 'línea' : 'líneas'}</span>
        </div>
        <p>Distribuidora San Antonio</p>
      </div>
    </header>
    <div className={checkout ? 'public-cart-body public-cart-body-checkout' : 'public-cart-body'} key={checkout ? 'checkout' : 'cart'}>
      {success && <div className="public-cart-success" role="status">
        <strong>¡Gracias por su compra!</strong>
        <p className="public-cart-success-number">Pedido #{success.idPedido}</p>
        <p>Su pedido ha sido enviado correctamente y está en proceso de revisión.</p>
        <p>Su pedido será confirmado por WhatsApp al llegar el comprobante.</p>
        <p>Total: <strong>{money.format(success.total)}</strong></p>
      </div>}
      {storageError && <p role="status">{storageError}</p>}
      {!items.length ? !success && <p>Agrega productos o surtidos desde el catálogo.</p> : checkout ? <PublicCheckoutForm items={items} total={total} onBack={() => setCheckout(false)} onBusy={value => onBusy?.(value)} onAddMore={onAddMore}
      onSuccess={order => { setSuccess(order); setCheckout(false); clear() }} /> :
      <ul className="public-cart-items">
        {items.map(item => <li key={item.idProductoPresentacion}>
          <div className="public-cart-thumbnail" aria-hidden="true">
            <CatalogImage key={item.urlImagen} url={item.urlImagen ?? null} name={item.producto} kind="productos" />
          </div>
          <div className="public-cart-line">
            <div className="public-cart-line-heading">
              <strong>{item.producto}</strong>
              <button type="button" className="public-cart-remove icon-btn" onClick={() => setQuantity(item, 0)}
                aria-label={`Eliminar ${item.producto}, ${item.presentacion}`}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
                </svg>
              </button>
            </div>
            <div className="public-cart-line-meta"><span>{item.presentacion}</span> {money.format(item.precio)} c/u</div>
            {item.idSurtido && <div className="public-cart-composition"><ul>{item.componentes?.map(c => <li key={c.idProducto}>{c.nombre}: {c.cantidad} unidades</li>)}</ul><small>Para cambiar las cantidades, edita el surtido desde el catálogo.</small></div>}
            <div className="public-cart-line-bottom">
              <div className="public-quantity" role="group" aria-label={`Cantidad de ${item.producto}, ${item.presentacion}`}>
                <button className="stepper-btn" type="button" aria-label={`Reducir ${item.producto}, ${item.presentacion}`}
                  disabled={!!item.idSurtido}
                  onClick={() => setQuantity(item, item.cantidad - 1)}>−</button>
                <output>{item.cantidad}</output>
                <button className="stepper-btn" type="button" aria-label={`Aumentar ${item.producto}, ${item.presentacion}`}
                  disabled={!!item.idSurtido || item.cantidad >= MAX_QUANTITY} onClick={() => setQuantity(item, item.cantidad + 1)}>+</button>
              </div>
              <strong>{money.format(Math.round(item.precio * 100) * item.cantidad / 100)}</strong>
            </div>
          </div>
        </li>)}
      </ul>}
    </div>
    {items.length > 0 && !checkout && <footer className="public-cart-summary">
      <div className="public-cart-counts"><span>Líneas del pedido <strong>{items.length}</strong></span><span>Total de unidades/bultos <strong>{count}</strong></span></div>
      <p className="public-cart-total">Total estimado <strong>{money.format(total)}</strong></p>
      <div className="public-cart-actions">
        <Button variant="primary" className="public-checkout-confirm" onClick={() => { setSuccess(null); setCheckout(true) }}>Confirmar pedido</Button>
        <Button variant="secondary" onClick={clear}>Vaciar carrito</Button>
      </div>
      <p className="public-cart-note">El carrito no reserva inventario. Los precios y existencias se verificarán al confirmar el pedido.</p>
    </footer>}
  </section>
}
