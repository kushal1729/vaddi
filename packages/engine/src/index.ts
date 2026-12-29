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

function whole(name: string, value: number, min: number) {
  if (!Number.isSafeInteger(value) || value < min) throw new RangeError(`${name} must be a whole number of at least ${min}`)
}

/** 30/360 day number: every month is 30 days, so each full month costs the same. */
function dayNumber(date: string): number {
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new RangeError(`invalid date: ${date}`)
  return parsed.getUTCFullYear() * 360 + parsed.getUTCMonth() * 30 + Math.min(parsed.getUTCDate(), 30)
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
    running += accrue(principalDue, annualBps, next - day)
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
      const unpaid = Math.max(earnedBefore - collected - capitalised, 0)
      capitalised += unpaid
      principalDue += unpaid
    }
  }
  advanceTo(end)

  const interestEarned = earnedBefore + toPaise(running)
  return { principalDue, interestDue: interestEarned - collected - capitalised, interestEarned, interestCollected: collected }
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
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

/** How many monthly due dates have passed, counting today. */
function dueCount(firstDue: string, asOf: string): number {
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
  const accruing = toPaise(accrue(now.principalDue, rateOn(terms, asOf), dayNumber(nextDate) - dayNumber(last)))
  const amount = Math.max(accruing + Math.min(balance, 0), 0) // less anything paid in advance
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
