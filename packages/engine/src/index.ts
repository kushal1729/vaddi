// All money is whole paise. All rates are yearly basis points (1% = 100).

export type LoanTerms = {
  principal: number
  annualBps: number
  startDate: string // YYYY-MM-DD
  compounding: 'none' | 'yearly'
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

  const events: { day: number; payment?: Payment }[] = payments
    .map((payment) => {
      whole('payment', payment.amount, 1)
      if (payment.date < terms.startDate) throw new RangeError('payment is before the loan started')
      return { day: dayNumber(payment.date), payment }
    })
    .filter(({ payment }) => payment.date <= asOf)
  if (terms.compounding === 'yearly') for (let day = start + 360; day <= end; day += 360) events.push({ day })
  events.sort((a, b) => a.day - b.day) // stable: a payment on an anniversary counts before compounding

  let principalDue = terms.principal
  let collected = 0
  let capitalised = 0
  let earnedBefore = 0 // rounded interest from completed compounding years
  let running = 0n // exact interest since then, rounded only when read
  let day = start

  const advanceTo = (next: number) => {
    running += accrue(principalDue, terms.annualBps, next - day)
    day = next
  }

  for (const { day: next, payment } of events) {
    advanceTo(next)
    if (payment?.kind === 'interest') collected += payment.amount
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
