import type { PublicCategory } from '../types/category'
import type { PublicBrand } from '../types/brand'
import { CatalogCategoriesList } from '../components/CatalogCategoriesList'
import { PublicBrandsList } from '../components/PublicBrandsList'
import { PublicProductsList } from '../components/PublicProductsList'
import { FloatingPublicCart } from '../components/FloatingPublicCart'
import { useEffect, useRef, useState } from 'react'
import { usePublicCategories } from '../hooks/usePublicCategories'
import { usePublicCart } from '../hooks/usePublicCart'
import './PublicCategoriesPage.css'
import { Button } from '../../../shared/ui/Button'

// Texto de búsqueda válido (2 a 100 caracteres, espacios normalizados) o vacío si todavía no alcanza.
function searchText(value: string) {
  const clean = value.trim().replace(/\s+/g, ' ')
  return clean.length >= 2 ? clean.slice(0, 100) : ''
}

export function PublicCategoriesPage() {
  const { items, loading, error, reload } = usePublicCategories()
  const [selectedCategory, setSelectedCategory] = useState<PublicCategory | null>(null)
  const [selectedBrand, setSelectedBrand] = useState<PublicBrand | null>(null)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const cart = usePublicCart()

  const headingRef = useRef<HTMLHeadingElement>(null)
  const navigationStarted = useRef(false)
  useEffect(() => {
    if (navigationStarted.current) headingRef.current?.focus()
    navigationStarted.current = true
  }, [selectedCategory, selectedBrand])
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
  function goToCategories() { clearSearch(); setSelectedBrand(null); setSelectedCategory(null) }

  const title = search ? `Resultados para “${search}”`
    : selectedBrand ? `Productos de ${selectedBrand.nombre}`
      : selectedCategory ? `Marcas de ${selectedCategory.nombre}` : 'Categorías disponibles'
  const sticky = !!selectedCategory || !!search

  return <div className="public-catalog">
    <a className="public-catalog-skip" href="#public-categories">Ir al catálogo</a>
    <header className="public-catalog-header">
      <a className="public-catalog-brand" href={`${import.meta.env.BASE_URL}catalogo`}>
        <img src={`${import.meta.env.BASE_URL}icono_principal.jpeg`} alt="" width="44" height="44" />
        <span>Distribuidora San Antonio<small>CATÁLOGO</small></span>
      </a>
      <form className="public-catalog-search" role="search" onSubmit={event => { event.preventDefault(); setSearch(searchText(query)) }}>
        <label htmlFor="public-catalog-search-input" className="public-catalog-sr-only">Buscar productos</label>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        <input id="public-catalog-search-input" type="search" value={query} maxLength={100} autoComplete="off"
          placeholder="Buscar productos o marcas…" onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape' && query) { event.preventDefault(); clearSearch() } }} />
      </form>
    </header>
    <main id="public-categories" className="public-catalog-main">
      <div className={sticky ? 'public-catalog-heading public-catalog-heading-sticky' : 'public-catalog-heading'}>
        <p className="public-catalog-eyebrow">EXPLORA NUESTROS PRODUCTOS</p>
        <nav className="public-catalog-breadcrumb" aria-label="Ruta del catálogo">
          <ol>
            {search || selectedCategory
              ? <li><button type="button" onClick={goToCategories}>Categorías</button></li>
              : <li aria-current="page">Categorías</li>}
            {search
              ? <li aria-current="page">Búsqueda</li>
              : selectedCategory && (selectedBrand
                ? <><li><button type="button" onClick={() => setSelectedBrand(null)}>{selectedCategory.nombre}</button></li>
                  <li aria-current="page">{selectedBrand.nombre}</li></>
                : <li aria-current="page">{selectedCategory.nombre}</li>)}
          </ol>
        </nav>
        <div className="public-catalog-title-row">
          {(selectedCategory || search) && <button type="button" className="public-catalog-back-icon"
            aria-label={search ? 'Cerrar la búsqueda' : selectedBrand ? 'Volver a las marcas' : 'Volver a las categorías'}
            title={search ? 'Cerrar la búsqueda' : selectedBrand ? 'Volver a las marcas' : 'Volver a las categorías'}
            onClick={() => {
              if (search) clearSearch()
              else if (selectedBrand) setSelectedBrand(null)
              else setSelectedCategory(null)
            }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m12 19-7-7 7-7M5 12h14" />
            </svg>
          </button>}
          <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        </div>
      </div>
      {!selectedCategory && !search && <p className="public-catalog-description">Conoce nuestras categorías.</p>}

      {search
        ? <PublicProductsList key={'buscar:' + search} source={{ texto: search }}
            cartItems={cart.items} setQuantity={cart.setQuantity} />
        : selectedBrand
        ? <PublicProductsList key={selectedBrand.idMarca} source={{ idMarca: selectedBrand.idMarca }}
            cartItems={cart.items} setQuantity={cart.setQuantity} />
        : selectedCategory
          ? <PublicBrandsList key={selectedCategory.idCategoria} idCategoria={selectedCategory.idCategoria}
              onSelect={setSelectedBrand} />
          : <>
            {loading && <p className="public-catalog-message" role="status">Cargando categorías…</p>}
            {!loading && error && <div className="public-catalog-message" role="alert">
              <p>{error}</p><Button variant="secondary" onClick={reload}>Reintentar</Button>
            </div>}
            {!loading && !error && !items.length &&
              <p className="public-catalog-message" role="status">Por ahora no hay categorías disponibles.</p>}
            {!loading && !error && items.length > 0 && <CatalogCategoriesList items={items} onSelect={setSelectedCategory} />}
          </>}

      <FloatingPublicCart items={cart.items} total={cart.total} count={cart.count} storageError={cart.storageError}
        setQuantity={cart.setQuantity} clear={cart.clear} />
    </main>
    <footer className="public-catalog-footer">Dist. San Antonio · Catálogo público</footer>
  </div>
}
