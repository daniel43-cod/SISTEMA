import type { PublicPresentation } from '../types/product.ts'
export function catalogPresentations<T extends PublicPresentation>(items: T[], id: string, mobile: boolean): T[] {
  return mobile ? items.filter(p => String(p.idProductoPresentacion) === id) : items
}
