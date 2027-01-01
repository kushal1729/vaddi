import { addMonths, dueCount, loanStatus, settlement, splitPayment, type BrokenMonth } from '@vaddi/engine'
import type { BankLoan, Book, DueItem, LentLoan } from './book'

/** Money due on a day, or the last day a promissory note is good for (with no amount). */
export type AheadItem = Omit<DueItem, 'what'> & { what: DueItem['what'] | 'noteEnds' }
type Due = { date: string; amount: number }

/** Interest due every month, as the engine counts it once each earlier month is paid. It stops on the day the principal is to be back. */
function interestAhead(loan: LentLoan | BankLoan, firstDue: string, today: string, until: string, broken: BrokenMonth): Due[] {
  const { terms, dues } = loan
  const found: Due[] = []
  const paid = [...loan.payments]
  if (dues.overdue > 0) {
    found.push({ date: dues.since!, amount: dues.overdue })
    paid.push({ kind: 'interest', amount: dues.overdue, date: today })
  }
  const now = loanStatus(terms, paid, today)
  const joined = now.interestEarned - now.interestCollected - now.interestDue // on a compounding loan this is in the principal already
  const end = loan.ends_on && loan.ends_on > today ? loan.ends_on : null
  for (let n = dueCount(firstDue, today); ; n++) {
    const next = addMonths(firstDue, n)
    const isLast = end !== null && end <= next
    const date = isLast ? end : next
    if (date > until) return found
    let amount: number
    if (isLast) {
      const all = settlement(terms, paid, date, broken)
      amount = all.principal + all.interest - Math.max(now.principalDue, 0)
    } else {
      const then = loanStatus(terms, paid, date)
      amount = then.interestEarned - then.interestCollected - joined
    }
    if (amount > 0) {
      found.push({ date, amount })
      paid.push({ kind: 'interest', amount, date })
    }
    if (isLast) return found
  }
}

/** The instalments still to come. The engine splits each one, so the last is only what is left. */
function emisAhead(loan: BankLoan, today: string, until: string): Due[] {
  const { terms, dues } = loan
  const emi = loan.emi_paise!, first = loan.first_due_on!
  const found: Due[] = []
  const paid = [...loan.payments]
  let done = loan.lines.reduce((sum, line) => sum + (line.isEmi && line.reversed === undefined ? line.interest + line.principal : 0), 0)
  const pay = (due: Due, on = due.date) => {
    found.push(due)
    done += due.amount
    const part = splitPayment(loanStatus(terms, paid, on).interestDue, due.amount)
    for (const kind of ['interest', 'principal'] as const) if (part[kind] > 0) paid.push({ kind, amount: part[kind], date: on })
  }
  if (dues.overdue > 0) pay({ date: dues.since!, amount: dues.overdue }, today)
  for (let n = dueCount(first, today); n < loan.emi_months!; n++) {
    const date = addMonths(first, n)
    if (date > until) break
    const { principalDue, interestDue } = loanStatus(terms, paid, date)
    const amount = Math.min(emi, (n + 1) * emi - done, principalDue + Math.max(interestDue, 0)) // less any paid ahead
    if (amount > 0) pay({ date, amount })
  }
  return found
}

/** Everything that falls due up to a day, on both sides, as if each amount is paid on its day. What is late already comes first, under the day it was due. */
export function duesAhead(book: Book, until: string): AheadItem[] {
  const { today } = book
  const items: AheadItem[] = []
  for (const loan of book.lent.filter((l) => !l.settled)) {
    const base = { id: loan.id, side: 'lent', name: loan.borrower.name, photo: loan.borrower.photo, number: loan.number } as const
    const broken = (book.lender?.broken_month ?? 'days') as BrokenMonth
    for (const due of interestAhead(loan, addMonths(loan.start_date, 1), today, until, broken)) items.push({ ...base, what: 'whatVaddi', ...due })
    if (loan.final) items.push({ ...base, what: 'whatPrincipalBack', ...loan.final })
    if (loan.note_until && loan.note_until >= today) items.push({ ...base, what: 'noteEnds', date: loan.note_until, amount: 0 })
  }
  for (const loan of book.bank.filter((b) => !b.settled)) {
    const base = { id: loan.id, side: 'owe', name: loan.bank_name } as const
    if (loan.repayment === 'emi') for (const due of emisAhead(loan, today, until)) items.push({ ...base, what: 'whatEmi', ...due })
    if (loan.repayment === 'interest') for (const due of interestAhead(loan, loan.first_due_on!, today, until, 'days')) items.push({ ...base, what: 'whatInterest', ...due })
    if (loan.final) items.push({ ...base, what: loan.repayment === 'bullet' ? 'whatFull' : 'whatPrincipal', ...loan.final })
  }
  return items.filter((item) => item.date <= until).sort((a, b) => a.date.localeCompare(b.date))
}
