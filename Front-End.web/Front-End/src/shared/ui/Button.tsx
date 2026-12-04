import type { ComponentPropsWithRef } from 'react'
import './controls.css'

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'
type ButtonProps = ComponentPropsWithRef<'button'> & {
  /** principal (por defecto), secundario, texto o peligro. */
  variant?: ButtonVariant
  /** sm 36 px (solo tablas en PC), md 44 px (normal), lg 52 px (acciones clave como Cobrar). */
  size?: ButtonSize
  /** Ocupa todo el ancho disponible. */
  block?: boolean
  /** Botón cuadrado de solo ícono; requiere aria-label. */
  icon?: boolean
  /** Muestra que la acción está en curso y evita un segundo clic. */
  loading?: boolean
}

export function Button({ children, className = '', type = 'button', variant = 'primary', size = 'md', block = false, icon = false, loading = false, disabled, ...props }: ButtonProps) {
  const classes = ['btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block', icon && 'btn-icon', className]
  return <button type={type} className={classes.filter(Boolean).join(' ')} disabled={disabled || loading}
    aria-busy={loading || undefined} {...props}>{children}</button>
}
