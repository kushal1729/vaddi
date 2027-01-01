// All money is whole paise. All rates are yearly basis points (1% = 100).

export type LoanTerms = {
  principal: number
  annualBps: number
  startDate: string // YYYY-MM-DD
  compounding: 'none' | 'yearly'
  rateChanges?: { date: string; annualBps: number }[] // a floating bank rate
}
export type Payment = { kind: 'interest' | 'principal'; amount: number; date: string }
/** Negative dues mean credit: interest paid in advance, or principal overpaid. */
export type LoanStatus = {
  principalDue: number
  interestDue: number
  interestEarned: number
  interestCollected: number
}
export type Instalment = { month: number; interest: number; principal: number; balance: number }

/** The largest loan, ₹10,000 crore. Interest that joins the principal stops there, so every figure stays exact however old the loan is. */
export const LARGEST = 1e13

function whole(name: string, value: number, min: number) {
  if (!Number.isSafeInteger(value) || value < min) throw new RangeError(`${name} must be a whole number of at least ${min}`)
}

/** 30/360 day number: every month is 30 days, so each full month costs the same. A book asks for the same few dates over and over, so they are remembered. */
const known = new Map<string, number>()
function dayNumber(date: string): number {
  const found = known.get(date)
  if (found !== undefined) return found
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new RangeError(`invalid date: ${date}`)
  const day = parsed.getUTCFullYear() * 360 + parsed.getUTCMonth() * 30 + Math.min(parsed.getUTCDate(), 30)
  if (known.size > 20_000) known.clear()
  known.set(date, day)
  return day
}

const DIVISOR = 360n * 10_000n
const toPaise = (paiseBpsDays: bigint) => Number((paiseBpsDays + DIVISOR / 2n) / DIVISOR)
const accrue = (principal: number, annualBps: number, days: number) => BigInt(Math.max(principal, 0)) * BigInt(annualBps) * BigInt(days)

/** ₹2 vaddi is 200 paise per ₹100 per month. */
export function vaddiToAnnualBps(paisePerHundredPerMonth: number): number {
  whole('vaddi', paisePerHundredPerMonth, 0)
  return paisePerHundredPerMonth * 12
}

export function monthlyInterest(principal: number, annualBps: number): number {
  whole('principal', principal, 0)
  whole('annualBps', annualBps, 0)
  return toPaise(accrue(principal, annualBps, 30))
}

export function loanStatus(terms: LoanTerms, payments: Payment[], asOf: string): LoanStatus {
  whole('principal', terms.principal, 1)
  whole('annualBps', terms.annualBps, 0)
  const start = dayNumber(terms.startDate)
  const end = dayNumber(asOf)
  if (asOf < terms.startDate) throw new RangeError('asOf is before the loan started')

  const events: { day: number; payment?: Payment; annualBps?: number }[] = payments
    .map((payment) => {
      whole('payment', payment.amount, 1)
      if (payment.date < terms.startDate) throw new RangeError('payment is before the loan started')
      return { day: dayNumber(payment.date), payment }
    })
    .filter(({ payment }) => payment.date <= asOf)
  for (const change of terms.rateChanges ?? []) {
    whole('annualBps', change.annualBps, 0)
    if (change.date <= asOf) events.push({ day: Math.max(dayNumber(change.date), start), annualBps: change.annualBps })
  }
  if (terms.compounding === 'yearly') for (let day = start + 360; day <= end; day += 360) events.push({ day })
  events.sort((a, b) => a.day - b.day) // stable: a payment on an anniversary counts before compounding

  let annualBps = terms.annualBps
  let principalDue = terms.principal
  let collected = 0
  let capitalised = 0
  let earnedBefore = 0 // rounded interest from completed compounding years
  let running = 0n // exact interest since then, rounded only when read
  let day = start

  const advanceTo = (next: number) => {
    if (next !== day) running += accrue(principalDue, annualBps, next - day)
    day = next
  }

  for (const { day: next, payment, annualBps: newRate } of events) {
    advanceTo(next)
    if (newRate !== undefined) annualBps = newRate
    else if (payment?.kind === 'interest') collected += payment.amount
    else if (payment) principalDue -= payment.amount
    else {
      earnedBefore += toPaise(running)
      running = 0n
      const unpaid = Math.min(Math.max(earnedBefore - collected - capitalised, 0), Math.max(LARGEST - principalDue, 0))
      capitalised += unpaid
      principalDue += unpaid
    }
  }
  advanceTo(end)

  const interestEarned = earnedBefore + toPaise(running)
  return { principalDue, interestDue: interestEarned - collected - capitalised, interestEarned, interestCollected: collected }
}

/** What is still owed of the principal on a day: loanStatus does the work only when unpaid interest can join it. */
export function principalOn(terms: LoanTerms, payments: Payment[], date: string): number {
  if (terms.compounding === 'yearly') return loanStatus(terms, payments, date).principalDue
  return payments.reduce((left, p) => (p.kind === 'principal' && p.date <= date ? left - p.amount : left), terms.principal)
}

/** Monthly instalment, rounded to the paisa. Banks may round to the rupee instead. */
export function emi(principal: number, annualBps: number, months: number): number {
  whole('principal', principal, 1)
  whole('annualBps', annualBps, 0)
  whole('months', months, 1)
  const r = annualBps / 120_000
  return Math.round(r === 0 ? principal / months : (principal * r) / (1 - (1 + r) ** -months))
}

export function emiSchedule(principal: number, annualBps: number, months: number): Instalment[] {
  const instalment = emi(principal, annualBps, months)
  let balance = principal
  return Array.from({ length: months }, (_, i) => {
    const interest = monthlyInterest(balance, annualBps)
    // The last instalment absorbs the rounding.
    const paid = i === months - 1 ? balance : Math.min(instalment - interest, balance)
    balance -= paid
    return { month: i + 1, interest, principal: paid, balance }
  })
}

/** The rate in force on a day. */
export function rateOn(terms: LoanTerms, date: string): number {
  return (terms.rateChanges ?? [])
    .filter((change) => change.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1)?.annualBps ?? terms.annualBps
}

/** The same day n months later, or that month's last day when it is shorter. */
export function addMonths(date: string, months: number): string {
  dayNumber(date) // rejects a bad date
  const count = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + months
  const year = Math.floor(count / 12), month = count - year * 12 + 1
  const lastDay = month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : 30 + ((month + Math.floor(month / 8)) % 2)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${String(year).padStart(4, '0')}-${two(month)}-${two(Math.min(Number(date.slice(8)), lastDay))}`
}

/** How many monthly due dates have passed, counting today. */
export function dueCount(firstDue: string, asOf: string): number {
  if (asOf < firstDue) return 0
  const months = (Number(asOf.slice(0, 4)) - Number(firstDue.slice(0, 4))) * 12 + Number(asOf.slice(5, 7)) - Number(firstDue.slice(5, 7))
  return addMonths(firstDue, months) <= asOf ? months + 1 : months
}

/** Clears interest first; what is left goes to principal. */
export function splitPayment(interestDue: number, amount: number): { interest: number; principal: number } {
  whole('payment', amount, 1)
  const interest = Math.min(amount, Math.max(interestDue, 0))
  return { interest, principal: amount - interest }
}

/** What a month that has begun but not ended costs: its days, half or all of it, or all of it. */
export type BrokenMonth = 'days' | 'half' | 'full'
/** What closes a loan on a day. The ledger counts by the day; this adds what the lender's custom charges on top. */
export function settlement(terms: LoanTerms, payments: Payment[], asOf: string, broken: BrokenMonth = 'days'): { principal: number; interest: number } {
  const status = loanStatus(terms, payments, asOf)
  const principal = Math.max(status.principalDue, 0)
  const days = broken === 'days' ? 0 : (dayNumber(asOf) - dayNumber(terms.startDate)) % 30
  const charged = days === 0 ? 0 : broken === 'half' && days <= 15 ? 15 : 30
  const extra = charged ? toPaise(accrue(principal, rateOn(terms, asOf), charged - days)) : 0
  return { principal, interest: Math.max(status.interestDue + extra, 0) }
}

export type Dues = {
  overdue: number // fallen due and unpaid, including anything due today
  since: string | null // the oldest unpaid due date
  next: { date: string; amount: number } | null
}

/** Interest collected or paid every month, with the principal returned separately. */
export function interestDues(terms: LoanTerms, payments: Payment[], asOf: string, firstDue = addMonths(terms.startDate, 1)): Dues {
  const now = loanStatus(terms, payments, asOf)
  const count = dueCount(firstDue, asOf)
  const last = count > 0 ? addMonths(firstDue, count - 1) : terms.startDate
  const paidSince = payments.reduce((sum, p) => sum + (p.kind === 'interest' && p.date > last && p.date <= asOf ? p.amount : 0), 0)
  const balance = loanStatus(terms, payments, last).interestDue - paidSince
  const overdue = Math.max(balance, 0)

  const monthly = monthlyInterest(Math.max(now.principalDue, 0), rateOn(terms, asOf))
  const behind = monthly > 0 ? Math.min(Math.ceil(overdue / monthly), count) : count
  const nextDate = addMonths(firstDue, count)
  // Everything earned by then, as principal really stood day by day, less what was paid, what joined the principal, and what is late already.
  const then = loanStatus(terms, payments.filter((p) => p.date <= asOf), nextDate)
  const joined = now.interestEarned - now.interestCollected - now.interestDue
  const amount = Math.max(then.interestEarned - then.interestCollected - joined - overdue, 0)
  return {
    overdue,
    since: overdue > 0 ? addMonths(firstDue, count - Math.max(behind, 1)) : null,
    next: now.principalDue > 0 && amount > 0 ? { date: nextDate, amount } : null,
  }
}

/** A fixed instalment every month. `paid` counts instalments only, not extra principal. */
export function emiDues(plan: { emi: number; months: number; firstDue: string }, paid: number, owedNow: number, asOf: string): Dues {
  whole('emi', plan.emi, 1)
  whole('months', plan.months, 1)
  if (owedNow <= 0) return { overdue: 0, since: null, next: null }
  const count = Math.min(dueCount(plan.firstDue, asOf), plan.months)
  const balance = count * plan.emi - paid
  const overdue = Math.min(Math.max(balance, 0), owedNow)
  const amount = Math.min(plan.emi + Math.min(balance, 0), owedNow - overdue)
  return {
    overdue,
    since: overdue > 0 ? addMonths(plan.firstDue, Math.floor(paid / plan.emi)) : null,
    next: count < plan.months && amount > 0 ? { date: addMonths(plan.firstDue, count), amount } : null,
  }
}

/** What is lent and owed today, for looking ahead. */
export type Position = {
  lent: { principal: number; annualBps: number }[]
  vaddiDue: number
  // emi 0: the principal stays. paysInterest false: interest piles up until the end.
  debts: { principal: number; annualBps: number; interestDue: number; emi: number; paysInterest: boolean }[]
  cash: number // money kept from the lending; negative when you had to add your own
}
export type Ahead = { month: number; vaddi: number; bankInterest: number; lent: number; cash: number; owed: number; net: number }
export type Habits = {
  collected?: number // percent of the vaddi that really comes in; the rest is treated as lost
  repay?: boolean // use whatever is left each month to repay the costliest bank loan
  spend?: number // taken out each month for something else, such as the household
}

/**
 * Month by month from today (month 0). `net` is what is lent and kept, less what is owed: at 0 the two sides balance.
 * Assumes borrowers keep the principal, and bank loans without an EMI are renewed at the same rate.
 */
export function project(now: Position, months: number, { collected = 100, repay = false, spend = 0 }: Habits = {}): Ahead[] {
  whole('months', months, 0)
  whole('collected', collected, 0)
  whole('spend', spend, 0)
  const debts = now.debts.map((debt) => ({ ...debt }))
  const lent = now.lent.reduce((sum, loan) => sum + loan.principal, 0)
  const vaddi = Math.round((now.lent.reduce((sum, loan) => sum + monthlyInterest(loan.principal, loan.annualBps), 0) * collected) / 100)
  let cash = now.cash
  const at = (month: number, bankInterest: number): Ahead => {
    const owed = debts.reduce((sum, debt) => sum + debt.principal + debt.interestDue, 0)
    return { month, vaddi: month ? vaddi : 0, bankInterest, lent, cash, owed, net: lent + now.vaddiDue + cash - owed }
  }
  const points = [at(0, 0)]
  for (let month = 1; month <= months; month++) {
    let bankInterest = 0
    cash += vaddi - spend
    for (const debt of debts) {
      const interest = monthlyInterest(debt.principal, debt.annualBps)
      bankInterest += interest
      if (!debt.paysInterest) { debt.interestDue += interest; continue }
      const paid = debt.emi ? Math.min(debt.emi, debt.principal + interest) : interest
      debt.principal += interest - paid
      cash -= paid
    }
    if (repay) {
      for (const debt of debts.toSorted((a, b) => b.annualBps - a.annualBps)) {
        const interestPaid = Math.min(Math.max(cash, 0), debt.interestDue)
        const principalPaid = Math.min(Math.max(cash - interestPaid, 0), debt.principal)
        debt.interestDue -= interestPaid
        debt.principal -= principalPaid
        cash -= interestPaid + principalPaid
      }
    }
    points.push(at(month, bankInterest))
  }
  return points
}

/** Months until what is lent and kept covers everything owed: 0 if it already does, null if not within 50 years. */
export function monthsToZero(now: Position, habits?: Habits): number | null {
  return project(now, 600, habits).find((point) => point.net >= 0)?.month ?? null
}

/** The lowest vaddi, in paise per ₹100 a month on everything lent, that passes. Null if ₹20 is still not enough. */
function lowestVaddi(now: Position, passes: (at: Position) => boolean): number | null {
  const at = (vaddi: number): Position => ({ ...now, lent: now.lent.map((loan) => ({ ...loan, annualBps: vaddiToAnnualBps(vaddi) })) })
  let low = 0
  let high = 2000
  if (!passes(at(high))) return null
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (passes(at(middle))) high = middle
    else low = middle + 1
  }
  return low
}

/** The vaddi at which a month's vaddi just covers that month's bank interest. */
export const vaddiToCover = (now: Position, habits?: Habits) =>
  lowestVaddi(now, (at) => { const [, first] = project(at, 1, habits); return first!.vaddi >= first!.bankInterest })

/** The vaddi at which the two sides balance within this many months. */
export const vaddiToReachZero = (now: Position, months: number, habits?: Habits) =>
  lowestVaddi(now, (at) => project(at, months, habits).at(-1)!.net >= 0)
