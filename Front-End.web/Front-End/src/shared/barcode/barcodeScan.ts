// Lógica sin dependencias del lector: se puede probar con node --test.

// La cámara solo está disponible en HTTPS (o localhost) y en navegadores que la exponen.
export function canScanBarcodes(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

export const BARCODE_READER_ERROR = 'BarcodeReaderError'

export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'No hay permiso para usar la cámara. Actívalo en la configuración del navegador para este sitio y vuelve a intentarlo.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No se encontró una cámara en este dispositivo.'
  if (name === 'NotReadableError') return 'La cámara está ocupada por otra aplicación. Ciérrala y vuelve a intentarlo.'
  if (name === BARCODE_READER_ERROR) return 'No se pudo cargar el lector de códigos. Revisa la conexión e inténtalo de nuevo.'
  return 'No se pudo abrir la cámara.'
}

// Acepta un código solo cuando se lee igual en cuadros seguidos: evita lecturas a medias.
// Los cuadros sin código no reinician la cuenta; un código distinto sí.
export function createReadConfirmer(needed = 2) {
  let last = ''
  let count = 0
  return (value: string | null | undefined): string | null => {
    const code = value?.trim() ?? ''
    if (!code || code.length > 100) return null
    count = code === last ? count + 1 : 1
    last = code
    return count >= needed ? code : null
  }
}
