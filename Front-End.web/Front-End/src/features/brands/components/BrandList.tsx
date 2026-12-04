import type { ReactNode } from 'react'
﻿import { RowDetails } from '../../../shared/ui/RowDetails'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import type { BrandResponse } from '../types/brand'
import { Button } from '../../../shared/ui/Button'

// Recibe los datos del hook: muestra el listado y los estados de carga, error y vacío.
export function BrandList({ createAction, items, loading, error, reload, onEdit, onStateChange, pending = false }: {
  createAction?: ReactNode; items: BrandResponse[]; loading: boolean; error: string; reload: () => void; onEdit?: (brand: BrandResponse) => void; onStateChange?: (brand: BrandResponse) => void; pending?: boolean
}) {
  return <section className="brand-card brand-list-card" aria-labelledby="brand-list-title" aria-busy={loading || pending}>
    <div className="catalog-list-heading">
      <h2 id="brand-list-title">Marcas</h2>
      <div className="catalog-panel-actions"><RefreshButton onClick={reload} loading={loading || pending} label="Actualizar marcas" />{createAction}</div>
    </div>
 
    {loading && <p role="status">Cargando marcas…</p>}
    {error && <p className="brand-error" role="alert">{error}</p>}
    {!loading && !error && items.length === 0 && <p>No hay marcas para mostrar. Usa el botón + para crear una.</p>}
    <ul className="brand-mobile-cards" aria-label="Marcas">
      {items.map(item => <li key={item.idMarca}>
        <div className="brand-mobile-card-info">
          <strong>{item.nombre}</strong>
          <span><span className="sr-only">Categoría: </span>{item.nombreCategoria || 'No disponible'}</span>
          <span className={item.estado ? 'brand-mobile-status is-active' : 'brand-mobile-status is-inactive'}>{item.estado ? 'Activo' : 'Inactivo'}</span>
        </div>
        <RowDetails compact name={item.nombre} type="marca" image={item.urlImagen ?? null} disabled={loading || pending}
          fields={[{ label: 'Categoría', value: item.nombreCategoria || 'No disponible' }, { label: 'Estado', value: item.estado ? 'Activo' : 'Inactivo' }]}
          onEdit={onEdit ? () => onEdit(item) : undefined} editDisabled={!item.estado}
          actions={onStateChange && <Button variant={item.estado ? 'danger' : 'primary'} className={item.estado ? 'brand-detail-deactivate' : 'brand-detail-activate'} disabled={loading || pending} onClick={() => onStateChange(item)}>{item.estado ? 'Desactivar marca' : 'Activar marca'}</Button>} />
      </li>)}
    </ul>
    <div className="brand-table-scroll"><table className="brand-table">
      <thead><tr><th scope="col">Marca</th><th scope="col">Categoría</th><th scope="col">Editar</th><th scope="col">Estado</th></tr></thead><tbody>
      {items.map(item => <tr key={item.idMarca}><td className="catalog-clickable-row">
        <RowDetails name={item.nombre} type="marca" fields={[{ label: 'Categoría', value: item.nombreCategoria || 'No disponible' }, { label: 'Estado', value: item.estado ? 'Activo' : 'Inactivo' }]} image={item.urlImagen ?? null} disabled={loading || pending} />
                {/* nombre es la marca; nombreCategoria viene de su relación en la API. */}
        <strong>{item.nombre}</strong></td><td>{item.nombreCategoria || 'No disponible'}</td>
        <td className="brand-table-action">
        {onEdit && <Button variant="secondary" size="sm" className="brand-refresh" disabled={!item.estado || loading || pending}
          aria-label={"Editar " + item.nombre} onClick={() => onEdit(item)}>Editar</Button>}</td><td className="brand-table-action">
        {onStateChange && <button type="button"
          className={`brand-state-button ${item.estado ? 'brand-state-active' : 'brand-state-inactive'} status-toggle`}
          disabled={loading || pending} aria-pressed={item.estado}
          title={item.estado ? 'Desactivar marca' : 'Activar marca'}
          aria-label={`${item.estado ? 'Activo' : 'Inactivo'}: ${item.nombre}. ${item.estado ? 'Desactivar' : 'Activar'} marca`}
          onClick={() => onStateChange(item)}>{item.estado ? 'Activo' : 'Inactivo'}</button>}
        </td>
      </tr>)}
    </tbody></table></div>
  </section>
}





