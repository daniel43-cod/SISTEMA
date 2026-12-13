import type { PublicCategory } from '../types/category'
import type { PublicBrand } from '../types/brand'
import { CatalogCategoriesList } from '../components/CatalogCategoriesList'
import { PublicBrandsList } from '../components/PublicBrandsList'
import { PublicProductsList } from '../components/PublicProductsList'
import { FloatingPublicCart } from '../components/FloatingPublicCart'
import { PublicWhatsAppContact } from '../components/PublicWhatsAppContact'
import { useEffect, useId, useRef, useState } from 'react'
import { usePublicCategories } from '../hooks/usePublicCategories'
import { usePublicBrands } from '../hooks/usePublicBrands'
import { usePublicCart } from '../hooks/usePublicCart'
import './PublicCategoriesPage.css'
import { Button } from '../../../shared/ui/Button'

// Logo de la tienda junto al nombre en el encabezado. Oculto por ahora (la imagen sigue en public/);
// cambiar a true para mostrarlo otra vez.
const SHOW_STORE_LOGO = false

// Texto de búsqueda válido (2 a 100 caracteres, espacios normalizados) o vacío si todavía no alcanza.
function searchText(value: string) {
  const clean = value.trim().replace(/\s+/g, ' ')
  return clean.length >= 2 ? clean.slice(0, 100) : ''
}

function SidebarBrands({ categoryId, activeBrandId, onSelect }: {
  categoryId: number; activeBrandId?: number; onSelect: (brand: PublicBrand) => void
}) {
  const { items, loading, error, reload } = usePublicBrands(categoryId)
  if (loading) return <p role="status">Cargando marcas…</p>
  if (error) return <div role="alert"><p>{error}</p><button type="button" onClick={reload}>Reintentar</button></div>
  if (!items.length) return <p>No hay marcas disponibles.</p>
  return <ul>
    {items.map(brand => <li key={brand.idMarca}>
      <button type="button" aria-current={activeBrandId === brand.idMarca ? 'page' : undefined}
        onClick={() => onSelect(brand)}>{brand.nombre}</button>
    </li>)}
  </ul>
}

// Teléfono: marcas de la misma categoría en una fila deslizable, con la actual resaltada
// (mismo diseño y lugar que la fila de categorías).
function BrandChips({ categoryId, activeBrandId, onSelect }: {
  categoryId: number; activeBrandId: number; onSelect: (brand: PublicBrand) => void
}) {
  const { items } = usePublicBrands(categoryId)
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [activeBrandId, items])
  if (items.length < 2) return null
  return <nav className="public-catalog-category-chips" aria-label="Marcas de la categoría">
    <ul>{items.map(brand => <li key={brand.idMarca}>
      <button type="button" ref={brand.idMarca === activeBrandId ? activeRef : undefined}
        aria-current={brand.idMarca === activeBrandId ? 'page' : undefined} onClick={() => onSelect(brand)}>{brand.nombre}</button>
    </li>)}</ul>
  </nav>
}

// Teléfono: dentro de una categoría, todas las categorías en una fila deslizable debajo de la banda azul,
// con la actual resaltada, para pasar de una a otra sin volver al inicio.
function CategoryChips({ items, activeId, onSelect }: {
  items: PublicCategory[]; activeId: number; onSelect: (category: PublicCategory) => void
}) {
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [activeId])
  if (items.length < 2) return null
  return <nav className="public-catalog-category-chips" aria-label="Otras categorías">
    <ul>{items.map(category => <li key={category.idCategoria}>
      <button type="button" ref={category.idCategoria === activeId ? activeRef : undefined}
        aria-current={category.idCategoria === activeId ? 'page' : undefined} onClick={() => onSelect(category)}>{category.nombre}</button>
    </li>)}</ul>
  </nav>
}

export function PublicCategoriesPage() {
  const { items, loading, error, reload } = usePublicCategories()
  const [selectedCategory, setSelectedCategory] = useState<PublicCategory | null>(null)
  const [selectedBrand, setSelectedBrand] = useState<PublicBrand | null>(null)
  const [allBrands, setAllBrands] = useState(false)
  // Apartado "Surtidos": todos los surtidos (también siguen apareciendo dentro de su marca).
  const [allSurtidos, setAllSurtidos] = useState(false)
  // Desde dónde se abrió "Ver surtidos" (marca o marcas de una categoría), para la flecha de regresar.
  const [surtidosReturn, setSurtidosReturn] = useState<{ category: PublicCategory | null; brand: PublicBrand | null; allBrands: boolean } | null>(null)
  const [expandedCategoryId, setExpandedCategoryId] = useState<number | null>(null)
  const sidebarId = useId()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const cart = usePublicCart()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = menuRef.current
    if (!menuOpen || !dialog) return
    dialog.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [menuOpen])

  const headingRef = useRef<HTMLHeadingElement>(null)
  const navigationStarted = useRef(false)
  useEffect(() => {
    if (navigationStarted.current) headingRef.current?.focus()
    navigationStarted.current = true
  }, [selectedCategory, selectedBrand, allBrands, allSurtidos])
  useEffect(() => {
    const previous = document.title
    document.title = 'Catálogo | Dist. San Antonio'
    return () => { document.title = previous }
  }, [])
  // Busca cuando el cliente deja de escribir; Enter busca de inmediato.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchText(query)), 400)
    return () => window.clearTimeout(timer)
  }, [query])
  function clearSearch() { setQuery(''); setSearch('') }
  function openCatalog(showBrands: boolean, showSurtidos = false) {
    clearSearch()
    setSelectedBrand(null)
    setSelectedCategory(null)
    setAllBrands(showBrands)
    setAllSurtidos(showSurtidos)
    setSurtidosReturn(null)
    setExpandedCategoryId(null)
  }
  function openCategory(category: PublicCategory) {
    openCatalog(false)
    setSelectedCategory(category)
  }

  const title = search ? `Resultados para “${search}”`
    : selectedBrand ? `Productos de ${selectedBrand.nombre}`
      : selectedCategory ? `Marcas de ${selectedCategory.nombre}`
        : allSurtidos ? 'Surtidos disponibles' : allBrands ? 'Marcas disponibles' : 'Categorías disponibles'
  const sticky = !!selectedCategory || !!selectedBrand || !!search
  const backLabel = search ? 'Cerrar la búsqueda'
    : allSurtidos && surtidosReturn ? (surtidosReturn.brand ? `Volver a ${surtidosReturn.brand.nombre}`
      : surtidosReturn.category ? `Volver a las marcas de ${surtidosReturn.category.nombre}` : 'Volver a las marcas')
    : selectedBrand ? 'Volver a las marcas' : 'Volver a las categorías'
  const home = !search && !selectedCategory && !selectedBrand && !allBrands && !allSurtidos

  // Categorías con sus marcas desplegables: menú lateral en PC y panel del botón ☰ en el teléfono.
  // prefix evita ids repetidos entre las dos listas; onDone cierra el panel al elegir.
  function categoryList(prefix: string, onDone?: () => void) {
    return <ul>
      <li>
        <button type="button" aria-current={!search && !allBrands && !allSurtidos && !selectedCategory ? 'page' : undefined}
          onClick={() => { openCatalog(false); onDone?.() }}>Todos</button>
      </li>
      {items.map(category => {
        const expanded = expandedCategoryId === category.idCategoria
        const brandsId = prefix + '-' + category.idCategoria
        const activeCategory = !search && selectedCategory?.idCategoria === category.idCategoria
        return <li key={category.idCategoria}>
          <button type="button" className="public-catalog-category-toggle" aria-expanded={expanded} aria-controls={brandsId}
            aria-current={activeCategory && !selectedBrand ? 'page' : undefined}
            onClick={() => setExpandedCategoryId(expanded ? null : category.idCategoria)}>
            <span>{category.nombre}</span><span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          </button>
          <div id={brandsId} className="public-catalog-sidebar-brands" hidden={!expanded}>
            {expanded && <SidebarBrands categoryId={category.idCategoria}
              activeBrandId={activeCategory ? selectedBrand?.idMarca : undefined} onSelect={brand => {
                clearSearch()
                setAllBrands(false)
                setAllSurtidos(false)
                setSelectedCategory(category)
                setSelectedBrand(brand)
                onDone?.()
              }} />}
          </div>
        </li>
      })}
    </ul>
  }

  return <div className="public-catalog">
    <a className="public-catalog-skip" href="#public-categories">Ir al catálogo</a>
    <header className="public-catalog-header">
      <a className="public-catalog-brand" href={`${import.meta.env.BASE_URL}catalogo`}>
        {SHOW_STORE_LOGO && <img src={`${import.meta.env.BASE_URL}icono_principal.jpeg`} alt="" width="44" height="44" />}
        <span>Distribuidora San Antonio<small>CATÁLOGO</small></span>
      </a>
      <form className="public-catalog-search" role="search" onSubmit={event => { event.preventDefault(); setSearch(searchText(query)) }}>
        {items.length > 0 && <button type="button" className="public-catalog-menu-button" aria-label="Ver categorías"
          aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
            strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>}
        <span className="public-catalog-search-field">
          <label htmlFor="public-catalog-search-input" className="public-catalog-sr-only">Buscar productos</label>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input id="public-catalog-search-input" type="search" value={query} maxLength={100} autoComplete="off"
            placeholder="Buscar productos o marcas…" onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape' && query) { event.preventDefault(); clearSearch() } }} />
        </span>
      </form>
      <PublicWhatsAppContact />
    </header>
    <nav className="public-catalog-views" aria-label="Vistas del catálogo">
      <button type="button" aria-current={!allBrands && !allSurtidos && !search ? 'page' : undefined} onClick={() => openCatalog(false)}>Todas las categorías</button>
      <button type="button" aria-current={allBrands && !search ? 'page' : undefined} onClick={() => openCatalog(true)}>Marcas</button>
      <button type="button" aria-current={allSurtidos && !search ? 'page' : undefined} onClick={() => openCatalog(false, true)}>Surtidos</button>
    </nav>
    {/* Solo en la lista de marcas de la categoría; dentro de una marca (sus productos) no se muestra. */}
    {!search && selectedCategory && !selectedBrand && <CategoryChips items={items} activeId={selectedCategory.idCategoria} onSelect={openCategory} />}
    {/* Dentro de una marca: en el mismo lugar y con el mismo diseño, las marcas de la misma categoría. */}
    {!search && selectedCategory && selectedBrand && <BrandChips categoryId={selectedCategory.idCategoria}
      activeBrandId={selectedBrand.idMarca} onSelect={setSelectedBrand} />}
    <main id="public-categories" className={items.length ? 'public-catalog-main public-catalog-main-with-sidebar' : 'public-catalog-main'}>
      {items.length > 0 && <nav className="public-catalog-category-sidebar" aria-label="Categorías del catálogo">
        {categoryList(sidebarId)}
      </nav>}
      <div className="public-catalog-content">
      <div className={'public-catalog-heading' + (sticky ? ' public-catalog-heading-sticky' : '') + (home ? '' : ' public-catalog-heading-inner')}>
        <div className="public-catalog-eyebrow-row">
          <p className="public-catalog-eyebrow">EXPLORA NUESTROS PRODUCTOS</p>        </div>
        <nav className="public-catalog-breadcrumb" aria-label="Ruta del catálogo">
          <ol>
            {search || selectedCategory || allBrands || allSurtidos
              ? <li><button type="button" onClick={() => openCatalog(false)}>Categorías</button></li>
              : <li aria-current="page">Categorías</li>}
            {search
              ? <li aria-current="page">Búsqueda</li>
              : selectedCategory && (selectedBrand
                ? <><li><button type="button" onClick={() => setSelectedBrand(null)}>{selectedCategory.nombre}</button></li>
                  <li aria-current="page">{selectedBrand.nombre}</li></>
                : <li aria-current="page">{selectedCategory.nombre}</li>)}
            {!search && allBrands && (selectedBrand
              ? <><li><button type="button" onClick={() => setSelectedBrand(null)}>Marcas</button></li>
                <li aria-current="page">{selectedBrand.nombre}</li></>
              : <li aria-current="page">Marcas</li>)}
            {!search && allSurtidos && <li aria-current="page">Surtidos</li>}
          </ol>
        </nav>
        <div className="public-catalog-title-row">
          {/* También dentro de una marca abierta desde "Marcas" (sin categoría): regresa a la lista de marcas. */}
          {(selectedCategory || selectedBrand || search || (allSurtidos && surtidosReturn)) && <button type="button" className="public-catalog-back-icon"
            aria-label={backLabel} title={backLabel}
            onClick={() => {
              if (search) clearSearch()
              else if (allSurtidos && surtidosReturn) {
                // Regresa a la marca o a las marcas de la categoría desde donde abrió "Ver surtidos".
                setAllSurtidos(false)
                setAllBrands(surtidosReturn.allBrands)
                setSelectedCategory(surtidosReturn.category)
                setSelectedBrand(surtidosReturn.brand)
                setSurtidosReturn(null)
              }
              else if (selectedBrand) setSelectedBrand(null)
              else setSelectedCategory(null)
            }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m12 19-7-7 7-7M5 12h14" />
            </svg>
          </button>}
          {/* En el teléfono, "Categorías disponibles" queda solo para lectores de pantalla. */}
          <div className="public-catalog-title-text">
            <h1 ref={headingRef} tabIndex={-1} className={home ? 'public-catalog-home-title' : undefined}>{title}</h1>
          </div>
          {/* En las marcas de una categoría y dentro de una marca: enlace a la pestaña "Surtidos". */}
          {!search && (selectedCategory || selectedBrand) && <button type="button" className="public-catalog-surtidos-link"
            onClick={() => {
              const back = { category: selectedCategory, brand: selectedBrand, allBrands }
              openCatalog(false, true)
              setSurtidosReturn(back)
            }}>Ver surtidos →</button>}
        </div>
      </div>
      {search
        ? <PublicProductsList key={'buscar:' + search} source={{ texto: search }}
            cartItems={cart.items} setQuantity={cart.setQuantity} />
        : selectedBrand
        ? <PublicProductsList key={selectedBrand.idMarca} source={{ idMarca: selectedBrand.idMarca }}
            cartItems={cart.items} setQuantity={cart.setQuantity} />
        : selectedCategory
          ? <PublicBrandsList key={selectedCategory.idCategoria} source={selectedCategory.idCategoria}
              onSelect={setSelectedBrand} />
          : allSurtidos
          ? <PublicProductsList key="surtidos" source={{ surtidos: true }} cartItems={cart.items} setQuantity={cart.setQuantity} />
          : <>
            {loading && <p className="public-catalog-message" role="status">Cargando categorías…</p>}
            {!loading && error && <div className="public-catalog-message" role="alert">
              <p>{error}</p><Button variant="secondary" onClick={reload}>Reintentar</Button>
            </div>}
            {!loading && !error && allBrands && <PublicBrandsList source={items} onSelect={setSelectedBrand} />}
            {!loading && !error && !allBrands && !items.length &&
              <p className="public-catalog-message" role="status">Por ahora no hay categorías disponibles.</p>}
            {!loading && !error && !allBrands && items.length > 0 && <CatalogCategoriesList items={items} onSelect={openCategory} />}
          </>}
      </div>

      <FloatingPublicCart items={cart.items} total={cart.total} count={cart.count} storageError={cart.storageError}
        setQuantity={cart.setQuantity} clear={cart.clear}
        onAddMore={() => { openCatalog(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
    </main>
    <footer className="public-catalog-footer">Dist. San Antonio</footer>
    {menuOpen && <dialog ref={menuRef} className="public-catalog-menu" aria-labelledby="public-catalog-menu-title"
      onClose={() => setMenuOpen(false)} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="public-catalog-menu-content">
        <header>
          <h2 id="public-catalog-menu-title">Categorías</h2>
          <button type="button" className="public-catalog-menu-close" aria-label="Cerrar categorías" autoFocus
            onClick={() => menuRef.current?.close()}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </header>
        <nav aria-label="Categorías del catálogo">{categoryList(sidebarId + '-menu', () => menuRef.current?.close())}</nav>
      </div>
    </dialog>}
  </div>
}
