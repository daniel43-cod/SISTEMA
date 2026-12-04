import '../../../shared/ui/mobile-catalog-cards.css'
import type { ReactNode } from 'react'
﻿import { RowDetails } from '../../../shared/ui/RowDetails'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import { useState } from 'react'
import type { CategoryResponse } from '../types/category'
import { Button } from '../../../shared/ui/Button'

function CategoryImage({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState(false)
  const valid = url && (/^https:\/\//i.test(url) || /^\/uploads\/categorias\/[a-zA-Z0-9.-]+$/.test(url))
  return valid && !failed
    ? <img className="category-thumbnail" src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span className="category-thumbnail category-thumbnail-empty">Sin imagen</span>
}
export function CategoryList({ createAction, items, loading, error, reload, onEdit, editing, onStateChange, pending = false }: {
  createAction?: ReactNode; items: CategoryResponse[]; loading: boolean; error: string; reload: () => void
  onEdit?: (item: CategoryResponse) => void; editing: boolean; onStateChange?: (item: CategoryResponse) => void; pending?: boolean
}) {
  return <section className="category-card category-list-card" aria-labelledby="category-list-title" aria-busy={loading || pending}>
    <div className="catalog-list-heading">
      <h2 id="category-list-title">Categorías</h2>
      <div className="catalog-panel-actions"><RefreshButton onClick={reload} loading={loading || pending} label="Actualizar categorías" />{createAction}</div>
    </div>
    {loading && <p role="status">Cargando categorías…</p>}
    {error && <p className="category-error" role="alert">{error}</p>}
    {!loading && !error && !items.length && <p>No hay categorías para mostrar.</p>}
    <ul className="mobile-catalog-cards" aria-label="Categorías">
      {items.map(item => <li key={item.idCategoria}>
        <div className="mobile-catalog-card-info">
          <strong>{item.nombre}</strong>
          <span className={item.estado ? 'mobile-catalog-status is-active' : 'mobile-catalog-status is-inactive'}>{item.estado ? 'Activo' : 'Inactivo'}</span>
        </div>
        <RowDetails compact name={item.nombre} type="categoría" image={item.urlImagen ?? null} disabled={editing || loading || pending}
          fields={[{ label: 'Estado', value: item.estado ? 'Activo' : 'Inactivo' }]}
          onEdit={onEdit ? () => onEdit(item) : undefined} editDisabled={!item.estado}
          actions={onStateChange && <Button variant={item.estado ? 'danger' : 'primary'} className={item.estado ? 'catalog-detail-deactivate' : 'catalog-detail-activate'} disabled={editing || loading || pending} onClick={() => onStateChange(item)}>{item.estado ? 'Desactivar categoría' : 'Activar categoría'}</Button>} />
      </li>)}
    </ul>
    <div className="category-table-scroll"><table className="category-table"><thead><tr><th scope="col">Categorías</th><th scope="col">Editar</th><th scope="col">Estado</th></tr></thead><tbody>
      {items.map(item => <tr key={item.idCategoria}><td className="catalog-clickable-row"><div className="category-table-name">
        <RowDetails name={item.nombre} type="categoría" fields={[{ label: 'Estado', value: item.estado ? 'Activo' : 'Inactivo' }]} image={item.urlImagen ?? null} disabled={editing || loading || pending} />
        <CategoryImage key={item.urlImagen ?? ''} url={item.urlImagen} />
        <strong>{item.nombre}</strong></div></td>
        <td className="category-table-action">
        {onEdit && <Button variant="secondary" size="sm" className="category-list-action" disabled={!item.estado || editing || loading || pending}
          aria-label={'Editar ' + item.nombre} onClick={() => onEdit(item)}>Editar</Button>}</td><td className="category-table-action">
        {onStateChange && <button type="button"
          className={`category-state-button ${item.estado ? 'category-state-active' : 'category-state-inactive'} status-toggle`}
          disabled={editing || loading || pending} aria-pressed={item.estado}
          title={item.estado ? 'Desactivar categoría' : 'Activar categoría'}
          aria-label={`${item.estado ? 'Activo' : 'Inactivo'}: ${item.nombre}. ${item.estado ? 'Desactivar' : 'Activar'} categoría`}
          onClick={() => onStateChange(item)}>{item.estado ? 'Activo' : 'Inactivo'}</button>}
        </td></tr>)}
    </tbody></table></div>
  </section>
}



