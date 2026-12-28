import { ClientsPage } from '../../features/clients/pages/ClientsPage'
import { AccountsPage } from '../../features/accounts/pages/AccountsPage'
import { ReportsPage } from '../../features/reports/pages/ReportsPage'
import { OrdersPage } from '../../features/orders/pages/OrdersPage'
import { SaleListPage } from '../../features/sales/pages/SaleListPage'
import { SalesPage } from '../../features/sales/pages/SalesPage'
import { UsersPage } from '../../features/users/pages/UsersPage'
import { ExpensesPage } from '../../features/expenses/pages/ExpensesPage'
import { PurchasesPage } from '../../features/purchases/pages/PurchasesPage'
import { InventoryPage } from '../../features/inventory/pages/InventoryPage'
import type { InventorySearchRequest } from '../../features/inventory/pages/InventoryPage'
import { CashPage } from '../../features/cash/pages/CashPage'
import { Activity, useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../../features/auth'
import { CostNotificationsBell } from '../../features/cost-notifications/components/CostNotificationsBell'
import { ProductsPage } from '../pages/ProductsPage'
import type { ProductEditRequest } from '../pages/ProductsPage'
import { StaffNavigation } from '../navigation/StaffNavigation'
import { getStaffNavigation } from '../navigation/navigationItems'
import type { StaffSection } from '../navigation/navigationItems'
import { NavigationIcon } from '../navigation/NavigationIcon'
import './StaffLayout.css'
import { Button } from '../../shared/ui/Button'

const mobileNavigation = [
  { id: 'listado-ventas', label: 'Ventas' },
  { id: 'ventas', label: 'Vender' },
  { id: 'caja', label: 'Caja' },
] as const

const openedFromOrderNotice = () => new URLSearchParams(window.location.search).get('seccion') === 'pedidos'

export function StaffLayout() {
  const { session, logout } = useAuth()
  // Al tocar el aviso de un pedido nuevo, la app se abre con ?seccion=pedidos.
  const [selected, setSelected] = useState<StaffSection>(() => openedFromOrderNotice() ? 'pedidos' : 'ventas')
  const [expenseCreateRequest, setExpenseCreateRequest] = useState(0)
  const [productEdit, setProductEdit] = useState<ProductEditRequest | null>(null)
  const [inventorySearch, setInventorySearch] = useState<InventorySearchRequest | null>(null)
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 801px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 801px)')
    const update = () => setDesktop(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const [menuOpen, setMenuOpen] = useState(false)
  const [visited, setVisited] = useState<StaffSection[]>(() => openedFromOrderNotice() ? ['ventas', 'pedidos'] : ['ventas'])
  useEffect(() => {
    if (openedFromOrderNotice()) {
      const url = new URL(window.location.href)
      url.searchParams.delete('seccion')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
    if (!('serviceWorker' in navigator)) return
    // Con la app ya abierta, el service worker avisa para cambiar a Aprobar pedidos.
    const onMessage = (event: MessageEvent) => {
      if (event.data?.tipo !== 'abrir-seccion' || event.data.seccion !== 'pedidos') return
      setVisited(previous => previous.includes('pedidos') ? previous : [...previous, 'pedidos'])
      setSelected('pedidos')
      setMenuOpen(false)
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])
  const [, setCashOpen] = useState<boolean | null>(null)
  const contentRef = useRef<HTMLElement>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const accountRef = useRef<HTMLDivElement>(null)
  const accountButtonRef = useRef<HTMLButtonElement>(null)
  const accountPanelId = useId()
  const [cashHeaderTarget, setCashHeaderTarget] = useState<HTMLDivElement | null>(null)
  const [saleToolbarTarget, setSaleToolbarTarget] = useState<HTMLDivElement | null>(null)
  const [salesSearchTarget, setSalesSearchTarget] = useState<HTMLDivElement | null>(null)
  const [salesTitleTarget, setSalesTitleTarget] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!accountOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountRef.current?.contains(event.target)) {
        setAccountOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false)
        accountButtonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [accountOpen])

  if (!session) return null

  const items = getStaffNavigation(session.user.role)
  // La navegación solo muestra secciones del rol actual; la API valida permisos reales.
  const current = items.find(item => item.id === selected) ?? items[0]
  const roleLabel = session.user.role === 'ADMINISTRADOR' ? 'Administrador' : 'Vendedor'
  function selectSection(section: StaffSection) {
    setVisited(previous => previous.includes(section) ? previous : [...previous, section])
    setSelected(section)
    setMenuOpen(false)
    contentRef.current?.focus()
  }

  // En PC varias secciones ocultan la cabecera: la campana va en el menú lateral, siempre visible.
  const costBell = session.user.role === 'ADMINISTRADOR' && <CostNotificationsBell onEdit={productId => {
    setProductEdit({ productId, key: Date.now() })
    selectSection('productos')
  }} onViewInventory={productName => {
    setInventorySearch({ text: productName, key: Date.now() })
    selectSection('inventario')
  }} />

  const accountControls = (
<div className="staff-account" ref={accountRef}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setAccountOpen(false)
            }}>
            <button type="button" className="staff-account-toggle" ref={accountButtonRef}
              aria-label="Opciones de usuario" title="Opciones de usuario"
              aria-expanded={accountOpen} aria-controls={accountPanelId}
              onClick={() => setAccountOpen(open => !open)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
              </svg>
            </button>
            <div id={accountPanelId} className="staff-account-panel" hidden={!accountOpen}>
              <div className="staff-user"><strong>{session.user.name}</strong><span>{roleLabel}</span></div>
              <button type="button" className="staff-logout" onClick={() => logout()}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4" />
                </svg>
                Cerrar sesión
              </button>
            </div>
          </div>
  )

  return (
    <div className={`staff-shell ${current.id === 'listado-ventas' ? 'staff-shell-sale-list ' : ''}${current.id === 'caja' ? 'staff-shell-cash ' : current.id === 'ventas' ? 'staff-shell-sales ' : ''}${current.id === 'productos' ? 'staff-shell-products' : current.id === 'inventario' ? 'staff-shell-inventory' : current.id === 'compras' ? 'staff-shell-purchases' : current.id === 'pedidos' ? 'staff-shell-orders' : current.id === 'usuarios' ? 'staff-shell-users' : current.id === 'reportes' ? 'staff-shell-reports' : current.id === 'gastos' ? 'staff-shell-expenses' : current.id === 'cuentas' ? 'staff-shell-accounts' : current.id === 'clientes' ? 'staff-shell-clients' : ''}`}>
      <a className="staff-skip" href="#staff-content">Ir al contenido</a>
      {/* Teléfono: tocar fuera del menú abierto lo cierra. */}
      {!desktop && menuOpen && <div className="staff-menu-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)} />}
      <aside className="staff-sidebar">
        <div className="staff-brand">
          <img src={`${import.meta.env.BASE_URL}icono_principal.jpeg`} width="42" height="42" alt="" />
          <div><strong>Distribuidora San Antonio</strong><span>Punto de venta</span></div>
          {desktop && costBell}
        </div>
    
        <div id="staff-menu" className={`staff-menu ${menuOpen ? 'is-open' : ''}`}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setMenuOpen(false)
              document.querySelector<HTMLButtonElement>('.staff-menu-toggle')?.focus()
            }
          }}>
          <StaffNavigation items={items} selected={current.id} onSelect={selectSection} />
          <div className="staff-sidebar-footer"><div className="staff-sidebar-session"><span>Sesión de trabajo</span><strong>{roleLabel}</strong></div>{accountControls}</div>
        </div>
      </aside>

      <div className="staff-workspace">
        <header className="staff-header">
          <button type="button" className="staff-menu-toggle"
            aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen}
            aria-controls="staff-menu" onClick={() => {
              setMenuOpen(open => !open)
              setAccountOpen(false)
            }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          {current.id === 'clientes' && <h1 className="clients-mobile-title">Clientes</h1>}
          {current.id === 'pedidos' && <h1 className="orders-mobile-title">Pedidos</h1>}
          {current.id === 'cuentas' && <h1 className="accounts-mobile-title">Cuentas</h1>}
          {current.id === 'usuarios' && <h1 className="users-mobile-title">Usuarios</h1>}
          {current.id === 'reportes' && <h1 className="reports-mobile-title">Reportes</h1>}
          {current.id !== 'ventas' && current.id !== 'inventario' && current.id !== 'listado-ventas' && current.id !== 'caja' && current.id !== 'pedidos' && current.id !== 'usuarios' && current.id !== 'reportes' && current.id !== 'cuentas' && current.id !== 'clientes' && <div className="staff-page-heading">
            <div>{current.id !== 'productos' && <span className="staff-eyebrow">{current.group}</span>}
              <div className="staff-title-row"><h1>{current.label}</h1></div>
              <p>{current.description}</p>
            </div>
          </div>}
          {current.id === 'listado-ventas' && <div className="staff-sale-mobile-toolbar" ref={setSaleToolbarTarget} />}
          {current.id === 'caja' && <div className="cash-header-data" ref={setCashHeaderTarget} />}
          {current.id === 'ventas' && <div className="staff-sales-title" ref={setSalesTitleTarget} />}
          {current.id === 'ventas' && <div className="staff-sales-search" ref={setSalesSearchTarget} hidden={menuOpen} />}
          <div id="staff-inventory-search" hidden={current.id !== 'inventario' || menuOpen} />
          <div id="staff-product-search" hidden={current.id !== 'productos' || menuOpen} />
          {!desktop && costBell}
        </header>
        <main id="staff-content" className="staff-content" ref={contentRef} tabIndex={-1}>

          {items.filter(item => visited.includes(item.id) || item.id === current.id).map(item => (
            <Activity key={session.user.id + ':' + session.user.role + ':' + item.id} mode={item.id === current.id ? 'visible' : 'hidden'}>
              {item.id === 'clientes' ? <ClientsPage key={session.user.id} onOpenAccounts={() => selectSection('cuentas')} /> : item.id === 'cuentas' ? <AccountsPage key={session.user.id} /> : item.id === 'reportes' ? <ReportsPage key={session.user.id} /> : item.id === 'pedidos' ? <OrdersPage key={session.user.id} /> : item.id === 'listado-ventas' ? <SaleListPage key={session.user.id} toolbarTarget={saleToolbarTarget} /> : item.id === 'ventas' ? <SalesPage key={session.user.id} searchTarget={desktop ? null : salesSearchTarget} titleTarget={desktop ? null : salesTitleTarget} /> : item.id === 'usuarios' ? <UsersPage key={session.user.id} /> : item.id === 'inventario' ? <InventoryPage key={session.user.id} searchRequest={inventorySearch} /> : item.id === 'productos' ? <ProductsPage editRequest={productEdit} onEditClosed={() => setProductEdit(null)} /> : item.id === 'caja' ? <CashPage key={session.user.id} onOpenChange={setCashOpen} headerTarget={cashHeaderTarget} onAddExpense={() => { setExpenseCreateRequest(value => value + 1); selectSection('gastos') }} /> : item.id === 'compras' ? <PurchasesPage key={session.user.id} /> : item.id === 'gastos' ? <ExpensesPage key={session.user.id} createRequest={expenseCreateRequest} /> : <section className="staff-empty" aria-labelledby="staff-empty-title">
            <span className="staff-empty-icon"><NavigationIcon section={item.id} /></span>
            <h2 id="staff-empty-title">{item.label} estará disponible próximamente</h2>
            <p>Por ahora, las operaciones de esta sección aún no están habilitadas.</p>
            <Button variant="text" className="staff-text-link" onClick={() => selectSection('ventas')}>Ir a ventas</Button>
          </section>}
            </Activity>
          ))}
        </main>
        <nav className="staff-mobile-navigation" aria-label="Navegación principal">
          {mobileNavigation.filter(shortcut => items.some(item => item.id === shortcut.id)).map(shortcut => (
            <button key={shortcut.id} type="button" aria-current={current.id === shortcut.id ? 'page' : undefined}
              onClick={() => selectSection(shortcut.id)}>
              <NavigationIcon section={shortcut.id} />
              <span>{shortcut.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  )
}
