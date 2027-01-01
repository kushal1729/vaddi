import { addMonths, dueCount, interestDues, loanStatus, type LoanTerms, type Payment } from './index'

/** One loan, as its lender recorded it. */
export type LoanRecord = {
  terms: LoanTerms
  payments: Payment[]
  endsOn?: string | null // the day the borrower agreed to return the principal
  closed?: { on: string; lost: boolean } | null
}
/** One month's vaddi: when it fell due, and when it was paid. */
export type Due = { date: string; amount: number; paidOn: string | null; daysLate: number }
export type ScorePart = { key: 'onTime' | 'behind' | 'amount' | 'returned' | 'length'; points: number; weight: number }
export type RepaymentScore = {
  score: number | null // 0 to 100; null while there is too little to go on
  parts: ScorePart[]
  cap: 'lost' | 'behind' | null // what holds the score down, whatever the parts add up to
  dues: number // months of vaddi looked at
  paidOnTime: number
  behindDays: number // how late the oldest unpaid amount is today
  paid: number // everything paid back so far
  owed: number
  returns: number // loans whose principal should be back by now, or is
  returnedOnTime: number
  months: number // since the first loan
}

const DAY = 86_400_000
const daysBetween = (from: string, to: string) => Math.max(Math.round((Date.parse(to) - Date.parse(from)) / DAY), 0)
const earlier = (a: string, b: string) => (a < b ? a : b)

/** Straight lines between the given points. */
function curve(x: number, points: [number, number][]) {
  const next = points.findIndex(([at]) => at >= x)
  if (next === -1) return points.at(-1)![1]
  if (next === 0) return points[0]![1]
  const [x0, y0] = points[next - 1]!, [x1, y1] = points[next]!
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)
}

/**
 * The last three years of monthly dues. Money covers the oldest due first, and a month counts as paid
 * once 90% of it is in, so rounding is not lateness. On a compounding loan, vaddi still unpaid at the
 * end of a year joins the principal: those months stay unpaid and the next year starts clean.
 */
export function dueHistory({ terms, payments, closed }: LoanRecord, asOf: string, most = 36): Due[] {
  const end = closed ? earlier(closed.on, asOf) : asOf
  if (end < terms.startDate) return []
  const count = dueCount(addMonths(terms.startDate, 1), end)
  const received = payments.filter((p) => p.kind === 'interest' && p.date <= end).sort((a, b) => a.date.localeCompare(b.date))
  const at = (n: number) => loanStatus(terms, payments, addMonths(terms.startDate, n))
  const yearly = terms.compounding === 'yearly'
  const first = Math.max(count - most, 0)
  let before = at(first).interestEarned
  return Array.from({ length: count - first }, (_, i) => {
    const n = first + i + 1
    const date = addMonths(terms.startDate, n)
    const earned = at(n).interestEarned
    const amount = earned - before
    before = earned
    const lastYear = yearly && n > 12 ? at(12 * Math.floor((n - 1) / 12)) : null
    const joined = lastYear ? lastYear.interestEarned - lastYear.interestCollected - lastYear.interestDue : 0
    const until = yearly ? addMonths(terms.startDate, 12 * Math.ceil(n / 12)) : end
    let total = 0
    const paidOn = received.find((p) => (total += p.amount) >= earned - joined - amount * 0.1 && p.date <= until)?.date ?? null
    return { date, amount, paidOn, daysLate: daysBetween(date, paidOn ?? end) }
  }).filter((due) => due.amount > 0)
}

/*
 * The formula. Repaying on time decides most of it, as in the credit scores people know: payment history is
 * 35% of FICO and 41% of VantageScore 4.0, followed by the amount owed and the length of the record.
 * docs/score.md explains it and lists the sources.
 */
const WEIGHTS = { onTime: 45, behind: 20, amount: 15, returned: 10, length: 10 }
const GRACE = 3 // days: a payment this late still counts as on time
const FADES = 12 // months for a past month to count half as much
const UNKNOWN = { months: 3, points: 60 } // a short record starts near the middle and has to earn the rest
// Points out of 100, by days late, by share paid back, or by months. Between two points it is a straight line.
const LATE: [number, number][] = [[GRACE, 100], [15, 83], [22, 67], [30, 50], [60, 33], [90, 17], [120, 0]] // PAYDEX, with "prompt" as 100
const BEHIND: [number, number][] = [[GRACE, 100], [30, 60], [60, 30], [90, 0]] // the 30, 60 and 90 days at which banks mark a loan
const RETURNED: [number, number][] = [[7, 100], [30, 75], [90, 40], [180, 0]]
const PAID_BACK: [number, number][] = [[0, 20], [0.25, 55], [0.5, 80], [1, 100]]
const GOOD_MONTHS: [number, number][] = [[0, 0], [6, 40], [12, 65], [24, 90], [36, 100]]
const CAPS = { lost: 25, behind: 40 }
export const bandOf = (score: number) => (score >= 80 ? 'strong' : score >= 60 ? 'fair' : score >= 40 ? 'care' : 'weak')

/** How well one person repays you, from your own records only. It is not a credit bureau score. */
export function repaymentScore(loans: LoanRecord[], asOf: string): RepaymentScore {
  const started = loans.filter((loan) => loan.terms.startDate <= asOf)
  const all = started.map((loan) => {
    const closed = loan.closed && loan.closed.on <= asOf ? loan.closed : null
    const until = closed ? closed.on : asOf
    const status = loanStatus(loan.terms, loan.payments, until)
    const over = Boolean(closed) || (status.principalDue <= 0 && status.interestDue <= 0)
    const history = dueHistory({ ...loan, closed }, asOf)
    const since = over ? null : interestDues(loan.terms, loan.payments, asOf).since
    const principalPaid = loan.payments.filter((p) => p.kind === 'principal' && p.date <= until)
    const backOn = closed?.lost ? null : status.principalDue <= 0 ? principalPaid.map((p) => p.date).sort().at(-1) ?? until : closed ? closed.on : null
    return {
      closed, over, history, backOn,
      behind: since ? daysBetween(since, asOf) : 0,
      owed: over && !closed?.lost ? 0 : Math.max(status.principalDue, 0) + Math.max(status.interestDue, 0),
      paid: status.interestCollected + principalPaid.reduce((sum, p) => sum + p.amount, 0),
      // Only a loan with an agreed date can be late in coming back. One that is still not due says nothing yet.
      returnLate: closed?.lost ? Infinity : loan.endsOn && (backOn || loan.endsOn < asOf) ? daysBetween(loan.endsOn, backOn ?? asOf) : backOn ? 0 : null,
    }
  })

  // A due that is unpaid but still within the days of grace has not been missed yet.
  const dues = all.flatMap((loan) => loan.history).filter((due) => due.paidOn || due.daysLate > GRACE)
  const returns = all.flatMap((loan) => loan.returnLate ?? [])
  const behindDays = Math.max(0, ...all.map((loan) => loan.behind))
  const paid = all.reduce((sum, loan) => sum + loan.paid, 0)
  const owed = all.reduce((sum, loan) => sum + loan.owed, 0)
  const months = started.length ? dueCount(addMonths(started.map((loan) => loan.terms.startDate).sort()[0]!, 1), asOf) : 0

  // Bigger and more recent months count for more.
  const weigh = (due: Due) => due.amount * 0.5 ** (daysBetween(due.date, asOf) / 30 / FADES)
  const usual = (UNKNOWN.months * dues.reduce((sum, due) => sum + due.amount, 0)) / Math.max(dues.length, 1)
  const total = dues.reduce((sum, due) => sum + weigh(due), usual)
  const paidOnTime = dues.filter((due) => due.paidOn && due.daysLate <= GRACE).length
  const points: Record<ScorePart['key'], number | null> = {
    onTime: total ? dues.reduce((sum, due) => sum + weigh(due) * curve(due.daysLate, LATE), usual * UNKNOWN.points) / total : null,
    behind: all.some((loan) => !loan.over) ? curve(behindDays, BEHIND) : null,
    amount: paid + owed ? curve(owed ? paid / owed : 1, PAID_BACK) : null,
    returned: returns.length ? returns.reduce((sum, days) => sum + curve(days, RETURNED), 0) / returns.length : null,
    length: curve(Math.min(months, paidOnTime), GOOD_MONTHS),
  }
  // A part with nothing to judge hands its weight to the others.
  const used = (Object.keys(WEIGHTS) as ScorePart['key'][]).filter((key) => points[key] !== null)
  const share = used.reduce((sum, key) => sum + WEIGHTS[key], 0)
  const parts = used.map((key) => ({ key, points: Math.round(points[key]!), weight: WEIGHTS[key] / share }))

  const cap = all.some((loan) => loan.closed?.lost) ? 'lost' : behindDays > 90 ? 'behind' : null
  const enough = dues.length >= 3 || all.some((loan) => loan.over) || cap !== null
  const sum = used.reduce((s, key) => s + (points[key]! * WEIGHTS[key]) / share, 0)
  return {
    score: enough ? Math.round(cap ? Math.min(sum, CAPS[cap]) : sum) : null,
    parts, cap, dues: dues.length, paidOnTime,
    behindDays, paid, owed, returns: returns.length, returnedOnTime: returns.filter((days) => days <= 7).length, months,
  }
}
