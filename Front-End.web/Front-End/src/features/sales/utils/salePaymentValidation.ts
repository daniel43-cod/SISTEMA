import { cashCents } from './saleValidation.ts'

export function salePaymentIssues(amount: string, note: string, balance: number): { amount?: string; note?: string } {
  const issues: { amount?: string; note?: string } = {}
  const cents = cashCents(amount)
  if (cents === null || cents <= 0)
    issues.amount = 'Ingresa un monto mayor a cero, con máximo dos decimales.'
  else if (!Number.isFinite(balance) || cents > Math.round(balance * 100))
    issues.amount = 'El monto no puede superar el saldo pendiente.'
  if (note.trim().length > 100) issues.note = 'La observación no puede superar los 100 caracteres.'
  return issues
}
