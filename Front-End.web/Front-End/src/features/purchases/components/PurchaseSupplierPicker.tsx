import { useId, useRef, useState } from 'react'
import type { Supplier } from '../types/purchase'
import { supplierMatches } from '../utils/supplierSearch'

export function PurchaseSupplierPicker({ suppliers, value, disabled, onChange }: {
  suppliers: Supplier[]; value: string; disabled: boolean; onChange: (name: string, id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const matches = supplierMatches(suppliers, value)
  const expanded = open && !!matches.length && !disabled
  const index = Math.min(active, matches.length - 1)
  function choose(supplier: Supplier) {
    onChange(supplier.nombre, String(supplier.idProveedor)); setOpen(false); input.current?.focus()
  }
  return <div className="purchase-supplier-picker" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <label>Distribuidora<input ref={input} id="purchase-supplier" value={value} placeholder="Busca o escribe una distribuidora" required maxLength={100} autoComplete="off" disabled={disabled}
      role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      aria-activedescendant={expanded ? `${id}-${matches[index].idProveedor}` : undefined} aria-describedby="purchase-supplier-hint"
      onFocus={() => setOpen(true)} onChange={event => {
        const name = event.target.value
        const existing = suppliers.find(s => s.nombre.trim().toLocaleUpperCase('es-GT') === name.trim().toLocaleUpperCase('es-GT'))
        onChange(name, existing ? String(existing.idProveedor) : ''); setActive(0); setOpen(true)
      }} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape') { setOpen(false); return }
        if (!expanded) return
        if (event.key === 'Enter') { event.preventDefault(); choose(matches[index]) }
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive((index + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length) }
      }} /></label>
    {expanded && <ul id={id} role="listbox" aria-label="Proveedores existentes" className="purchase-supplier-matches">
      {matches.map((supplier, i) => <li id={`${id}-${supplier.idProveedor}`} key={supplier.idProveedor} role="option" aria-selected={i === index}>
        <button type="button" tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => choose(supplier)}>{supplier.nombre}</button>
      </li>)}
    </ul>}
  </div>
}
