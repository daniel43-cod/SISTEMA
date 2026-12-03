// Se importa de forma diferida: el lector (~1 MB) solo se descarga al abrir la cámara.
import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill'
// El archivo .wasm se sirve desde la propia app; por defecto la librería lo pediría a un CDN externo.
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { BARCODE_READER_ERROR } from './barcodeScan'

// Formatos de productos de tienda: EAN/UPC y los lineales más comunes.
const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'] as const

let ready: Promise<unknown> | null = null

export async function createBarcodeDetector() {
  ready ??= prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => path.endsWith('.wasm') ? wasmUrl : prefix + path },
    fireImmediately: true,
  })
  try {
    await ready
  } catch (cause) {
    ready = null
    const error = new Error('No se pudo cargar el lector de códigos.', { cause })
    error.name = BARCODE_READER_ERROR
    throw error
  }
  return new BarcodeDetector({ formats: [...formats] })
}
