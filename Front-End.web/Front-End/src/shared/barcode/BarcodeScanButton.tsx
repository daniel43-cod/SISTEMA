import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { canScanBarcodes, cameraErrorMessage, createReadConfirmer } from './barcodeScan'
import './BarcodeScanButton.css'

const cameraIcon = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8" />
</svg>

// Botón que abre la cámara y entrega el código leído. No se muestra si el dispositivo no tiene cámara disponible.
export function BarcodeScanButton({ onCode, label = 'Escanear código de barras con la cámara', className = '' }: {
  onCode: (code: string) => void; label?: string; className?: string
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  if (!canScanBarcodes()) return null
  function close() { setOpen(false); button.current?.focus() }
  return <>
    <button ref={button} type="button" className={`barcode-scan-button ${className}`.trim()} aria-label={label} title={label}
      onClick={() => setOpen(true)}>{cameraIcon}</button>
    {open && createPortal(<BarcodeScannerDialog onClose={close} onCode={code => { close(); onCode(code) }} />, document.body)}
  </>
}

function BarcodeScannerDialog({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const titleId = useId()
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const onCodeRef = useRef(onCode)
  useEffect(() => { onCodeRef.current = onCode })
  useEffect(() => { dialog.current?.showModal() }, [])

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    const confirm = createReadConfirmer()
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
        })
        const element = video.current
        if (stopped || !element) return
        element.srcObject = stream
        await element.play()
        const detector = await (await import('./barcodeReader')).createBarcodeDetector()
        if (stopped) return
        setScanning(true)
        const read = async () => {
          if (stopped) return
          try {
            if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
              const found = await detector.detect(element)
              const code = confirm(found.find(item => item.rawValue.trim())?.rawValue)
              if (code && !stopped) {
                stopped = true
                navigator.vibrate?.(80)
                onCodeRef.current(code)
                return
              }
            }
          } catch { /* Un cuadro que no se pudo analizar se ignora; se intenta con el siguiente. */ }
          if (!stopped) timer = window.setTimeout(read, 120)
        }
        void read()
      } catch (failure) {
        if (!stopped) setError(cameraErrorMessage(failure))
      }
    })()
    // Al cerrar se apaga la cámara: el indicador del celular deja de mostrarse.
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [])

  return <dialog ref={dialog} className="barcode-scanner" aria-labelledby={titleId} onClose={onClose}>
    <div className="barcode-scanner-view">
      <video ref={video} muted playsInline aria-hidden="true" />
      {!error && <div className="barcode-scanner-guide" aria-hidden="true" />}
    </div>
    <div className="barcode-scanner-footer">
      <h2 id={titleId}>Escanear código de barras</h2>
      {error ? <p role="alert" className="barcode-scanner-error">{error}</p>
        : <p role="status">{scanning ? 'Apunta la cámara al código de barras.' : 'Abriendo la cámara…'}</p>}
      <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
    </div>
  </dialog>
}
