import { addMonths, loanStatus, principalOn, settlement, type BrokenMonth, type LoanTerms, type Payment } from '@vaddi/engine'
import type { BankLoan, Book, LedgerLine, LentLoan } from './book'

/** The day a person's tax year starts, where that is not 1 January. */
const yearStarts: Record<string, string> = {
  AU: '07-01', BD: '07-01', ET: '07-08', GB: '04-06', HK: '04-01', IN: '04-01', LK: '04-01', MM: '04-01', MU: '07-01',
  NP: '07-17', // shortcut: some years it is 16 July, keep a list by year if lenders there ask
  NZ: '04-01', PK: '07-01', UG: '07-01', ZA: '03-01',
}
/** Undefined where the tax year is the calendar year. */
export const financialStart = (country = 'IN'): string | undefined => yearStarts[country]

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
const earlier = (a: string, b: string) => (a < b ? a : b)
const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0)

export type Year = { name: string; from: string; to: string }
/** The year a day falls in: "2026", or "2026–27" when it does not start in January. */
export function yearOf(date: string, start = '01-01'): Year {
  const first = Number(date.slice(0, 4)) - (date.slice(5) < start ? 1 : 0)
  return {
    name: start === '01-01' ? `${first}` : `${first}–${String(first + 1).slice(2)}`,
    from: `${first}-${start}`,
    to: addDays(`${first + 1}-${start}`, -1),
  }
}
/** Every year the book covers, newest first. */
export function yearsOf(book: Book, start?: string): Year[] {
  const oldest = [book.today, ...book.lent.map((l) => l.start_date), ...book.bank.map((b) => b.start_date)].sort()[0]!
  const years = [yearOf(book.today, start)]
  while (years.at(-1)!.from > oldest) years.push(yearOf(addDays(years.at(-1)!.from, -1), start))
  return years
}

type Loan = LentLoan | BankLoan
const lastDayOf = (loan: Loan, date: string) => (loan.closing ? earlier(loan.closing.closed_on, date) : date)
/** Unpaid interest that has joined the principal so far, on a loan that compounds. */
function joinedBy(terms: LoanTerms, payments: Payment[], date: string) {
  const { interestEarned, interestCollected, interestDue } = loanStatus(terms, payments, date)
  return interestEarned - interestCollected - interestDue
}

/** What had been paid on a loan by the end of a day. Interest that joined the principal is still interest: it counts as paid once the money first given is back. */
function paidBy(loan: Loan, date: string) {
  const { terms, payments } = loan
  const until = lastDayOf(loan, date)
  if (until < terms.startDate) return { interest: 0, principal: 0 }
  const paid = (kind: Payment['kind']) => sum(payments, (p) => (p.kind === kind && p.date <= until ? p.amount : 0))
  const returned = paid('principal')
  const beyond = returned - terms.principal
  const joined = beyond > 0 ? Math.min(beyond, joinedBy(terms, payments, until)) : 0
  return { interest: paid('interest') + joined, principal: returned - joined }
}

export type Figures = { interest: number; given: number; returned: number; letGo: number; letGoPrincipal: number; left: number }
/** One loan between two days. `given` is the loan itself, `left` the principal still out at the end. */
function figuresOf(loan: Loan, from: string, to: string): Figures {
  const before = paidBy(loan, addDays(from, -1)), after = paidBy(loan, to)
  const inside = (date?: string) => date !== undefined && date >= from && date <= to
  const { terms, payments, closing } = loan
  const lost = 'stillOut' in loan && inside(closing?.closed_on)
  return {
    interest: after.interest - before.interest,
    given: inside(terms.startDate) ? terms.principal : 0,
    returned: after.principal - before.principal,
    letGo: lost ? loan.letGo : 0,
    letGoPrincipal: lost ? Math.min(loan.stillOut, loan.letGo) : 0,
    left: terms.startDate > to || (closing && closing.closed_on <= to) ? 0 : Math.max(principalOn(terms, payments, to), 0),
  }
}
const add = (rows: Figures[]): Figures => ({
  interest: sum(rows, (r) => r.interest), given: sum(rows, (r) => r.given), returned: sum(rows, (r) => r.returned),
  letGo: sum(rows, (r) => r.letGo), letGoPrincipal: sum(rows, (r) => r.letGoPrincipal), left: sum(rows, (r) => r.left),
})

/** One year of the book, by what was really received and paid. A year that is not over stops today. */
export function yearReport(book: Book, year: Year) {
  const to = earlier(year.to, book.today)
  const rows = <L extends Loan>(loans: L[]) =>
    loans.map((loan) => ({ loan, figures: figuresOf(loan, year.from, to) })).filter(({ figures }) => Object.values(figures).some(Boolean))
  const lent = rows(book.lent), bank = rows(book.bank)
  const months = Array.from({ length: 12 }, (_, n) => addMonths(year.from, n)).filter((from) => from <= to).map((from) => {
    const end = earlier(addDays(addMonths(from, 1), -1), to)
    const total = (some: { loan: Loan }[]) => add(some.map(({ loan }) => figuresOf(loan, from, end)))
    return { from, lent: total(lent), bank: total(bank) }
  })
  return { to, lent, bank, months, totals: { lent: add(lent.map((r) => r.figures)), bank: add(bank.map((r) => r.figures)) } }
}
export type YearReport = ReturnType<typeof yearReport>

/** Full months and days between two dates, as the engine counts them: every month has 30 days. */
export function timeBetween(from: string, to: string) {
  // On these terms one day earns exactly 1, so the interest is the number of days.
  const days = loanStatus({ principal: 3_600_000, annualBps: 1, startDate: from, compounding: 'none' }, [], to).interestEarned
  return { months: Math.floor(days / 30), days: days % 30 }
}
/** How settlement() charges the days after the last full month. Null when there are none. */
export function brokenCount(days: number, broken: BrokenMonth): BrokenMonth | null {
  if (days === 0) return null
  return broken === 'half' && days > 15 ? 'full' : broken
}

export type StatementRow = { id: string; date: string; line?: LedgerLine; joined: number; balance: number }
/** A loan's entries up to a day, oldest first, each with the principal left after it. Interest that joins the principal gets a row of its own, so the balance can be followed. */
export function statementOf(loan: Loan, asOf: string) {
  const { terms, payments } = loan
  const until = lastDayOf(loan, asOf)
  const rows: Omit<StatementRow, 'balance'>[] = loan.lines.filter((line) => line.date <= until).map((line) => ({ id: line.id, date: line.date, line, joined: 0 }))
  let joined = 0
  for (let n = 12; terms.compounding === 'yearly' && addMonths(terms.startDate, n) <= until; n += 12) {
    const anniversary = addMonths(terms.startDate, n)
    // On a loan given on 29 February the engine's year ends a day after the 28th.
    for (const date of [anniversary, addDays(anniversary, 1)].filter((day) => day <= until)) {
      const more = joinedBy(terms, payments, date) - joined
      if (more > 0) rows.push({ id: date, date, joined: more })
      joined += more
    }
  }
  let balance = terms.principal
  return rows.toSorted((a, b) => a.date.localeCompare(b.date)).map((row): StatementRow => {
    balance += row.joined - (row.line && row.line.reversed === undefined ? row.line.principal : 0)
    return { ...row, balance }
  })
}

/** What closes a loan on a day, how the unfinished month was counted, and any interest already paid ahead. */
export function owedOn({ terms, payments }: Loan, date: string, broken: BrokenMonth) {
  const counted = brokenCount(timeBetween(terms.startDate, date).days, broken)
  const byTheDay = counted === null || counted === 'days' // otherwise the custom has used up some of what was ahead
  return { ...settlement(terms, payments, date, broken), counted, ahead: byTheDay ? Math.max(-loanStatus(terms, payments, date).interestDue, 0) : 0 }
}
