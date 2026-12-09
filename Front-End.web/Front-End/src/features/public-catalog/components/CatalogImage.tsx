import { useState } from 'react'

export function CatalogImage({ url, name, kind }: {
  url: string | null
  name: string
  kind: 'categorias' | 'marcas' | 'productos'
}) {
  const [failed, setFailed] = useState(false)
  const localPattern = kind === 'categorias'
    ? /^\/uploads\/categorias\/[a-zA-Z0-9.-]+$/
    : kind === 'marcas'
      ? /^\/uploads\/marcas\/[a-zA-Z0-9.-]+$/
      : /^\/uploads\/productos\/[a-zA-Z0-9.-]+$/
  let valid = Boolean(url && localPattern.test(url))
  if (url?.startsWith('https://')) {
    try {
      const parsed = new URL(url)
      valid = Boolean(parsed.hostname) && !parsed.username && !parsed.password
    } catch { valid = false }
  }
  return <div className="public-category-image">
    {valid && !failed
      ? <img src={url!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <div className="public-category-placeholder">
          <span aria-hidden="true">{name.trim().slice(0, 2).toLocaleUpperCase('es')}</span>
          <small>Sin imagen</small>
          {/* En la PC se muestra este ícono en lugar de las letras y el texto. */}
          <svg className="public-category-placeholder-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" />
          </svg>
        </div>}
  </div>
}
