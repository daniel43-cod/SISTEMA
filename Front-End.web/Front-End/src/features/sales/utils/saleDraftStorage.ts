import type { SaleComponent, SaleLine } from './saleValidation.ts'

const key = 'sistema.sale-draft.v1'
const recoveryWindowMs = 30 * 60 * 1000

type DraftLine = { presentationId: number; quantity: string; discount?: string; componentes?: SaleComponent[] }
type Draft = { userId: number; expiresAt: number; lines: DraftLine[] }

function validLine(line: DraftLine) {
  return line && Number.isSafeInteger(line.presentationId) && typeof line.quantity === 'string' &&
    (line.discount === undefined || typeof line.discount === 'string') &&
    (line.componentes === undefined || (Array.isArray(line.componentes) && line.componentes.every(component =>
      component && Number.isSafeInteger(component.id_producto) && Number.isSafeInteger(component.cantidad))))
}

export function clearSaleDraft(userId?: number) {
  try {
    if (userId === undefined || readDraft()?.userId === userId) sessionStorage.removeItem(key)
  } catch { /* El almacenamiento puede estar bloqueado. */ }
}

function readDraft(): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Draft | null
    if (draft && Number.isSafeInteger(draft.userId) && Number.isFinite(draft.expiresAt) &&
        draft.expiresAt > Date.now() && Array.isArray(draft.lines) && draft.lines.every(validLine)) return draft
    sessionStorage.removeItem(key)
  } catch { /* Un borrador ilegible no se restaura. */ }
  return null
}

export function keepSaleDraftFor(userId: number) {
  if (readDraft()?.userId !== userId) clearSaleDraft()
}

export function loadSaleDraft(userId: number): DraftLine[] {
  const draft = readDraft()
  return draft?.userId === userId ? draft.lines : []
}

export function saveSaleDraft(userId: number, sessionExpiresAt: number, lines: SaleLine[]) {
  if (!lines.length) { clearSaleDraft(userId); return }
  const draft: Draft = {
    userId,
    expiresAt: sessionExpiresAt + recoveryWindowMs,
    lines: lines.map(({ presentation, quantity, discount, componentes }) => ({
      presentationId: presentation.id_producto_presentacion, quantity, discount, componentes,
    })),
  }
  try { sessionStorage.setItem(key, JSON.stringify(draft)) }
  catch { /* Si el almacenamiento falla, el carrito sigue disponible en memoria. */ }
}
