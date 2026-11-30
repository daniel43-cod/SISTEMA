import { useEffect, useId, useRef, useState } from 'react'
import type { PublicPresentation } from '../types/product'
import './CatalogPresentationPicker.css'

const money = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })
export function useCatalogMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 800px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 800px)')
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return mobile
}
export function CatalogPresentationPicker({ name, items, value, onChange, disabled = false, showStockBorder = false }: { name: string; items: PublicPresentation[]; value: string; onChange: (id: string) => void; disabled?: boolean; showStockBorder?: boolean }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const selected = items.find(p => String(p.idProductoPresentacion) === value)
  const options = items.map(p => ({ value: String(p.idProductoPresentacion), available: p.disponible,
    label: `${p.nombre} · ${money.format(p.precio)}${p.disponible ? '' : ' · Agotado'}` }))
  const expanded = open && !disabled
  const index = Math.min(active, options.length - 1)
  function choose(next: string) { onChange(next); setOpen(false); trigger.current?.focus({ preventScroll: true }) }
  function toggle() { setActive(Math.max(0, options.findIndex(p => p.value === value))); setOpen(v => !v) }
  useEffect(() => {
    if (!expanded) return
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [expanded])
  useEffect(() => { if (expanded) list.current?.children[index]?.scrollIntoView({ block: 'nearest' }) }, [expanded, index])
  return <div className="catalog-presentation-picker" ref={wrapper} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    {!showStockBorder && <span>Presentación</span>}<button ref={trigger} type="button" className="catalog-presentation-trigger" role="combobox"
      data-stock={showStockBorder && selected ? (selected.disponible ? 'available' : 'unavailable') : undefined}
      aria-label={showStockBorder && selected ? `Presentación de ${name}: ${selected.nombre}, ${selected.disponible ? 'disponible' : 'agotada'}` : `Presentación de ${name}`}
      aria-haspopup="listbox" aria-expanded={expanded} aria-controls={expanded ? id : undefined} aria-activedescendant={expanded ? `${id}-${index}` : undefined}
      disabled={disabled} onClick={toggle} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!expanded) { setActive(Math.max(0, options.findIndex(p => p.value === value))); setOpen(true) }
          else setActive((index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
        } else if (expanded && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); choose(options[index].value) }
      }}><span>{selected ? (showStockBorder ? selected.nombre : `${selected.nombre} · ${money.format(selected.precio)}`) : showStockBorder ? 'Presentación' : 'Elegí una presentación'}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
    {expanded && <ul ref={list} id={id} role="listbox" aria-label={`Presentaciones de ${name}`} className="catalog-presentation-list">
      {options.map((p, i) => <li key={p.value} id={`${id}-${i}`} role="option" aria-selected={value === p.value} className={i === index ? 'is-active' : undefined}>
        <button type="button" tabIndex={-1} data-stock={showStockBorder ? (p.available ? 'available' : 'unavailable') : undefined}
          onMouseDown={e => e.preventDefault()} onClick={() => choose(p.value)}>{p.label}</button>
      </li>)}
    </ul>}
  </div>
}
