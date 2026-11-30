import type { Supplier } from '../types/purchase.ts'

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
export function supplierMatches(suppliers: Supplier[], query: string): Supplier[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return words.length ? suppliers.filter(s => words.every(word => normalize(s.nombre).includes(word))).slice(0, 30) : []
}
