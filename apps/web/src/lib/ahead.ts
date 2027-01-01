import { addMonths, monthsToZero, project, vaddiToAnnualBps, vaddiToCover, vaddiToReachZero, type Ahead, type Habits, type Position } from '@vaddi/engine'
import type { Book } from './book'

/** Changes to try out. Amounts in paise; vaddi in paise per ₹100 a month. */
export type Plan = {
  cash?: number // money already in hand
  lendMore?: number
  lendVaddi?: number
  borrowMore?: number
  borrowBps?: number
  allVaddi?: number // the same vaddi on everything lent
}

/** Where the book stands today, with any changes to try. Money borrowed and not lent stays in hand. */
export function positionOf(book: Book, { cash = 0, lendMore = 0, lendVaddi = 0, borrowMore = 0, borrowBps = 0, allVaddi }: Plan = {}): Position {
  const lent = book.lent.filter((l) => l.principalOut > 0).map((l) => ({ principal: l.principalOut, annualBps: l.rate }))
  if (lendMore) lent.push({ principal: lendMore, annualBps: vaddiToAnnualBps(lendVaddi) })
  const debts = book.bank.filter((b) => !b.settled).map((b) => ({
    principal: Math.max(b.status.principalDue, 0), annualBps: b.rate, interestDue: Math.max(b.status.interestDue, 0),
    emi: b.repayment === 'emi' ? b.emi_paise! : 0, paysInterest: b.repayment !== 'bullet',
  }))
  if (borrowMore) debts.push({ principal: borrowMore, annualBps: borrowBps, interestDue: 0, emi: 0, paysInterest: true })
  return {
    lent: allVaddi === undefined ? lent : lent.map((loan) => ({ ...loan, annualBps: vaddiToAnnualBps(allVaddi) })),
    vaddiDue: book.totals.lentInterest, debts, cash: cash + borrowMore - lendMore,
  }
}

/** The average rate as people here say it: paise a month on each ₹100. */
export const vaddiRate = (interest: number, principal: number) => (principal ? Math.round((interest * 100_00) / principal) : 0)

/** Everything the projections screen shows and the assistant can quote. */
export function lookAhead(book: Book, months: number, plan?: Plan, habits?: Habits) {
  const now = positionOf(book, plan)
  const points = project(now, months, habits)
  const [start, first] = project(now, 1, habits) as [Ahead, Ahead]
  const zeroIn = monthsToZero(now, habits)
  const lendsAt = vaddiRate(first.vaddi, start.lent)
  return {
    start, points, end: points.at(-1)!,
    kept: first.vaddi - first.bankInterest - (habits?.spend ?? 0), // profit on interest in the first month, less what is taken out
    vaddi: first.vaddi, bankInterest: first.bankInterest, lendsAt,
    zeroIn, zeroBy: zeroIn === null ? null : addMonths(`${book.today.slice(0, 7)}-01`, zeroIn).slice(0, 7),
    toCover: start.lent ? vaddiToCover(now, habits) : null,
    toReachZero: start.lent ? vaddiToReachZero(now, months, habits) : null,
    lentToCover: lendsAt ? Math.ceil((first.bankInterest * 100_00) / lendsAt) : null, // how much must be out at today's vaddi
  }
}

/** The two sides as amounts that never go below zero: your own money put in counts as something to get back. */
export const have = (point: Ahead, vaddiDue: number) => point.lent + vaddiDue + Math.max(point.cash, 0)
export const need = (point: Ahead) => point.owed + Math.max(-point.cash, 0)
