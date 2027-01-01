import { emi, emiSchedule, monthlyInterest, settlement, type BrokenMonth } from '@vaddi/engine'
import { parsePercent } from '@/lib/money'
import { timeBetween } from '@/lib/report'

export type RateKind = 'vaddi' | 'yearly'
/** Reads a rate as yearly basis points. Vaddi may have four decimals here, so 10.5% a year turns into 0.875 and back. */
export function readRate(kind: RateKind, text: string): number | null {
  const typed = text.trim().replace(/[.,]$/, '') // "2." is on its way to "2.5"
  const hundredths = /^\d+[.,]\d{3,4}$/.test(typed) ? Number(typed.replace(',', '.')) * 100 : parsePercent(typed)
  const bps = hundredths === null ? Infinity : Math.round(hundredths * (kind === 'vaddi' ? 12 : 1))
  return bps <= 100_000 ? bps : null
}
export const writeRate = (kind: RateKind, bps: number) => String(Math.round(bps * (kind === 'vaddi' ? 1e4 / 1200 : 100)) / 1e4)

/** Interest on an amount from one day to another, the way the ledger would charge it. */
export function interestBetween(sum: { principal: number; annualBps: number; from: string; to: string; yearly: boolean; broken: BrokenMonth }) {
  const { principal, annualBps, from, to, yearly, broken } = sum
  const owed = settlement({ principal, annualBps, startDate: from, compounding: yearly ? 'yearly' : 'none' }, [], to, broken)
  const total = owed.principal + owed.interest
  return { ...timeBetween(from, to), interest: total - principal, total }
}

/** What stays with someone who borrows an amount at one yearly rate and lends it at another, each month. */
export const keptEachMonth = (principal: number, lendBps: number, borrowBps: number) => monthlyInterest(principal, lendBps) - monthlyInterest(principal, borrowBps)

/** Equal instalments, and what they cost altogether. */
export function instalments(principal: number, annualBps: number, months: number) {
  const interest = emiSchedule(principal, annualBps, months).reduce((sum, due) => sum + due.interest, 0)
  return { emi: emi(principal, annualBps, months), interest, total: principal + interest }
}
