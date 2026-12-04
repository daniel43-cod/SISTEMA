import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './catalog-row.css'
import { Button } from './Button'

export function RowDetails({ name, type, fields, image, disabled, compact = false, onEdit, editDisabled = false, actions }: {
  name: string; type: string; fields: { label: string; value: string }[]; image?: string | null; disabled: boolean; compact?: boolean; onEdit?: () => void; editDisabled?: boolean; actions?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [failed, setFailed] = useState(false)
  const source = image?.trim() ?? ''
  let safe = /^\/uploads\/(?:marcas|categorias)\/[a-zA-Z0-9_-]+\.(?:webp|png|jpe?g)$/i.test(source)
  if (source.startsWith('https://')) {
    try { const url = new URL(source); safe = Boolean(url.hostname) && !url.username && !url.password }
    catch { safe = false }
  }
  return <>
    <button type="button" className={compact ? "catalog-row-more" : "catalog-row-open"} disabled={disabled}
      aria-label={`Ver detalles de ${name}`} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{compact && <span aria-hidden="true">⋮</span>}</button>
    <dialog ref={dialog} className="catalog-row-dialog" data-detail-type={type} aria-label={`Detalles de ${type}: ${name}`}>
      <div className="catalog-row-dialog-heading"><h2>Detalles de {type}</h2>
        <button className="icon-btn" type="button" autoFocus onClick={() => dialog.current?.close()} aria-label="Cerrar detalles">×</button></div>
      <h3>{name}</h3>
      {image !== undefined && (safe && !failed
        ? <img key={source} className="catalog-row-dialog-image" src={source} alt={`Imagen de ${name}`} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <p>Sin imagen</p>)}
      <dl>{fields.map(field => <div key={field.label}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
      {onEdit && <Button variant="primary" className="catalog-detail-edit" disabled={disabled || editDisabled} onClick={() => { dialog.current?.close(); onEdit() }}>Editar</Button>}
      {actions}
      <Button variant="secondary" className="catalog-detail-close" onClick={() => dialog.current?.close()}>Cerrar</Button>
    </dialog>
  </>
}
