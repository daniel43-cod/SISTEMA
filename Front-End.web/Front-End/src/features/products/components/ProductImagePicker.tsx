import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Input } from '../../../shared/ui/Input'
import { Button } from '../../../shared/ui/Button'

export function ProductImagePicker({ url, file, onChange, disabled, currentImage, action }: {
  action?: ReactNode; currentImage?: string; url: string; file?: File; onChange: (url: string, file?: File) => void; disabled: boolean
}) {
  const [preview, setPreview] = useState('')
  const [failed, setFailed] = useState(false)
  const upload = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  function select(value?: File) {
    if (!value) return
    setPreview(URL.createObjectURL(value)); setFailed(false); onChange('', value)
  }
  const source = preview || (/^https:\/\//i.test(url) ? url : '') || (currentImage && (/^https:\/\//i.test(currentImage) || currentImage.startsWith('/uploads/productos/')) ? currentImage : '')
  return <fieldset disabled={disabled} className="product-image">
    <legend>Imagen (opcional)</legend>
    <Input label="Enlace de la imagen" type="url" value={url} maxLength={2048}
      onChange={event => { setPreview(''); setFailed(false); onChange(event.target.value) }} />
    <button type="button" className="product-preview" aria-label="Tomar fotografía"
      onClick={() => { if (camera.current) { camera.current.value = ''; camera.current.click() } }}>
      {source && !failed ? <img key={source} src={source} alt="Vista previa del producto"
        referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <span>{failed ? 'Imagen no disponible' : 'Toca para tomar una foto'}</span>}
    </button>
    <div className="product-actions">
      <Button variant="secondary" onClick={() => { if (upload.current) { upload.current.value = ''; upload.current.click() } }}>Importar imagen</Button>
      {action}
      {(url || file || currentImage) && <Button variant="secondary" onClick={() => { setPreview(''); setFailed(false); onChange('') }}>Quitar imagen</Button>}
    </div>
    <input hidden ref={upload} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => select(event.target.files?.[0])} />
    <input hidden ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => select(event.target.files?.[0])} />
    {file && <small>{file.name}</small>}
  </fieldset>
}
