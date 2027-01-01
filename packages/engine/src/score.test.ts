import { expect, test } from 'vitest'
import { addMonths, type LoanTerms, type Payment } from './index'
import { bandOf, dueHistory, repaymentScore, type LoanRecord } from './score'

const today = '2026-12-29'
const lakh = 1_00_000_00 // ₹1,00,000
const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)

/** ₹1,00,000 at ₹2 vaddi, with every month paid this many days late; null is never paid. */
function loan(startDate: string, late: (month: number) => number | null, more: Partial<LoanRecord> & { principal?: number; compounding?: LoanTerms['compounding'] } = {}): LoanRecord {
  const { principal = lakh, compounding = 'none', ...rest } = more
  const payments: Payment[] = []
  for (let n = 1; addMonths(startDate, n) <= today; n++) {
    const days = late(n)
    const date = days === null ? null : plusDays(addMonths(startDate, n), days)
    if (date && date <= today) payments.push({ kind: 'interest', amount: principal / 50, date })
  }
  return { terms: { principal, annualBps: 2400, startDate, compounding }, payments, ...rest }
}
const scoreOf = (...loans: LoanRecord[]) => repaymentScore(loans, today).score!

test('each month is on time, late or unpaid, and money covers the oldest month first', () => {
  const record = loan('2026-08-10', (n) => (n === 2 ? null : 0)) // September paid, October missed, November and December paid
  expect(dueHistory(record, today)).toEqual([
    { date: '2026-09-10', amount: 2_000_00, paidOn: '2026-09-10', daysLate: 0 },
    { date: '2026-10-10', amount: 2_000_00, paidOn: '2026-11-10', daysLate: 31 },
    { date: '2026-11-10', amount: 2_000_00, paidOn: '2026-12-10', daysLate: 30 },
    { date: '2026-12-10', amount: 2_000_00, paidOn: null, daysLate: 19 },
  ])
})

test('vaddi paid in advance is never late, and a few rupees short still counts', () => {
  const { terms } = loan('2026-06-10', () => null)
  const upFront: LoanRecord = { terms, payments: [{ kind: 'interest', amount: 12_000_00, date: '2026-06-10' }] }
  expect(dueHistory(upFront, today).every((due) => due.daysLate === 0 && due.paidOn)).toBe(true)
  const short: LoanRecord = { terms, payments: [{ kind: 'interest', amount: 1_950_00, date: '2026-07-10' }] }
  expect(dueHistory(short, today)[0]).toMatchObject({ paidOn: '2026-07-10', daysLate: 0 })
})

test('on a compounding loan, unpaid vaddi joins the principal and the next year starts clean', () => {
  const start = '2025-06-10'
  const { terms } = loan(start, () => null, { compounding: 'yearly' })
  // Nothing in the first year, so ₹1,24,000 earns ₹2,480 a month in the second. That is paid on time.
  const payments = [13, 14, 15, 16, 17, 18].map((n) => ({ kind: 'interest', amount: 2_480_00, date: addMonths(start, n) }) as const)
  const dues = dueHistory({ terms, payments }, today)
  expect(dues.slice(0, 12).every((due) => due.paidOn === null)).toBe(true)
  expect(dues.slice(12).map((due) => due.daysLate)).toEqual([0, 0, 0, 0, 0, 0])
})

test('paying on time for years scores high; paying late every month does not', () => {
  const steady = scoreOf(loan('2024-01-10', () => 0))
  const late = scoreOf(loan('2024-01-10', () => 45))
  expect(steady).toBeGreaterThanOrEqual(85)
  expect(late).toBeLessThan(60)
  expect(scoreOf(loan('2024-01-10', () => 3))).toBe(steady) // three days are not late
  expect(scoreOf(loan('2024-01-10', () => 10))).toBeLessThan(steady)
  expect([bandOf(steady), bandOf(late)]).toEqual(['strong', 'care'])
})

test('a short record is only fair, however good, and grows with every month paid', () => {
  const scores = ['2026-09-10', '2026-03-10', '2025-06-10', '2024-01-10'].map((start) => scoreOf(loan(start, () => 0)))
  expect(bandOf(scores[0]!)).toBe('fair')
  expect(scores).toEqual(scores.toSorted((a, b) => a - b))
})

test('the later the payments, the lower the score', () => {
  const scores = [0, 10, 20, 40, 70, 100].map((days) => scoreOf(loan('2024-01-10', () => days)))
  expect(scores).toEqual(scores.toSorted((a, b) => b - a))
})

test('old lateness fades, and recent lateness counts', () => {
  const lateThenGood = scoreOf(loan('2024-01-10', (n) => (n <= 12 ? 28 : 0)))
  const goodThenLate = scoreOf(loan('2024-01-10', (n) => (n > 23 ? 28 : 0)))
  expect(lateThenGood).toBeGreaterThan(goodThenLate)
})

test('more than 90 days behind, or money lost, holds the score down', () => {
  const stopped = repaymentScore([loan('2023-01-10', (n) => (n > 43 ? null : 0))], today)
  expect(stopped).toMatchObject({ cap: 'behind', score: 40 })
  const lost = repaymentScore([loan('2023-01-10', () => 0), loan('2024-01-10', () => 0, { closed: { on: '2026-01-10', lost: true } })], today)
  expect(lost).toMatchObject({ cap: 'lost', score: 25, owed: 2 * lakh + 1_266_67 }) // one still running, 19 days into a month, and one lost, which was not paid back
})

test('a much bigger loan lowers the score until more has been paid back', () => {
  const small = loan('2024-01-10', () => 0)
  const big = loan('2026-11-20', () => 0, { principal: 20 * lakh })
  expect(scoreOf(small, big)).toBeLessThan(scoreOf(small))
})

test('returning the principal late costs points; a loan that is not due yet does not', () => {
  const back = (on: string): LoanRecord => {
    const record = loan('2024-01-10', () => 0)
    return { ...record, endsOn: '2026-01-10', payments: [...record.payments.filter((p) => p.date <= on), { kind: 'principal', amount: lakh, date: on }] }
  }
  expect(scoreOf(back('2026-01-10'))).toBeGreaterThan(scoreOf(back('2026-06-10')))
  expect(repaymentScore([loan('2024-01-10', () => 0, { endsOn: '2027-01-10' })], today).returns).toBe(0)
  expect(repaymentScore([loan('2024-01-10', () => 0, { endsOn: '2026-10-10' })], today)).toMatchObject({ returns: 1, returnedOnTime: 0 })
})

test('says nothing until three months have fallen due', () => {
  expect(repaymentScore([], today)).toMatchObject({ score: null, months: 0 })
  expect(repaymentScore([loan('2026-10-20', () => 0)], today).score).toBeNull()
  expect(repaymentScore([loan('2026-09-20', () => 0)], today).score).not.toBeNull()
  expect(repaymentScore([loan('2027-02-01', () => 0)], today).score).toBeNull() // not started
})

test('the parts add up to the score', () => {
  const { parts, score } = repaymentScore([loan('2025-01-10', (n) => (n % 4 ? 0 : 20))], today)
  expect(parts.reduce((sum, part) => sum + part.weight, 0)).toBeCloseTo(1)
  expect(Math.abs(parts.reduce((sum, part) => sum + part.points * part.weight, 0) - score!)).toBeLessThan(1)
})
