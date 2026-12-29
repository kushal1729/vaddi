import { describe, expect, it } from 'vitest'
import { emi, emiSchedule, loanStatus, monthlyInterest, vaddiToAnnualBps, type Payment } from './index'

const LAKH = 1_00_000_00 // ₹1,00,000 in paise
const loan = { principal: LAKH, annualBps: 2400, startDate: '2026-01-15', compounding: 'none' } as const

describe('rates', () => {
  it('turns vaddi into a yearly rate', () => {
    expect(vaddiToAnnualBps(100)).toBe(1200) // ₹1 vaddi = 12%
    expect(vaddiToAnnualBps(150)).toBe(1800)
  })
  it('gives the ₹1,125 monthly spread for ₹2 vaddi funded at 10.5%', () => {
    expect(monthlyInterest(LAKH, 2400)).toBe(2_000_00)
    expect(monthlyInterest(LAKH, 1050)).toBe(875_00)
  })
})

describe('loanStatus, simple', () => {
  it('charges nothing on day zero', () => {
    expect(loanStatus(loan, [], '2026-01-15').interestDue).toBe(0)
  })
  it('charges every calendar month the same', () => {
    expect(loanStatus(loan, [], '2026-02-15').interestDue).toBe(2_000_00)
    expect(loanStatus(loan, [], '2026-03-15').interestDue).toBe(4_000_00)
    expect(loanStatus(loan, [], '2027-01-15').interestDue).toBe(24_000_00)
  })
  it('charges a broken month by the day, out of 30', () => {
    expect(loanStatus(loan, [], '2026-02-25').interestDue).toBe(2_666_67)
  })
  it('treats the 31st as the 30th', () => {
    const l = { ...loan, startDate: '2026-01-31' }
    expect(loanStatus(l, [], '2026-03-31').interestDue).toBe(4_000_00)
  })
  it('lowers interest from the day principal is part-paid', () => {
    const paid: Payment[] = [{ kind: 'principal', amount: LAKH / 2, date: '2026-02-15' }]
    expect(loanStatus(loan, paid, '2026-03-15')).toEqual({
      principalDue: LAKH / 2, interestDue: 3_000_00, interestEarned: 3_000_00, interestCollected: 0,
    })
  })
  it('does not depend on payment order and ignores later payments', () => {
    const paid: Payment[] = [
      { kind: 'interest', amount: 1_000_00, date: '2026-03-01' },
      { kind: 'principal', amount: 10_000_00, date: '2026-02-01' },
      { kind: 'interest', amount: 9_999_00, date: '2026-12-01' },
    ]
    const a = loanStatus(loan, paid, '2026-03-15')
    expect(a).toEqual(loanStatus(loan, [...paid].reverse(), '2026-03-15'))
    expect(a.interestCollected).toBe(1_000_00)
  })
  it('does not lose paise when a period is split', () => {
    const odd = { ...loan, principal: 33_333 }
    const splits: Payment[] = ['2026-01-20', '2026-01-27', '2026-02-03'].map((date) => ({ kind: 'interest', amount: 1, date }))
    expect(loanStatus(odd, splits, '2026-02-15').interestEarned).toBe(loanStatus(odd, [], '2026-02-15').interestEarned)
  })
  it('shows advance interest and overpaid principal as negative dues', () => {
    const paid: Payment[] = [
      { kind: 'interest', amount: 5_000_00, date: '2026-01-15' },
      { kind: 'principal', amount: LAKH + 100, date: '2026-01-15' },
    ]
    expect(loanStatus(loan, paid, '2026-06-15')).toMatchObject({ principalDue: -100, interestDue: -5_000_00, interestEarned: 0 })
  })
})

describe('loanStatus, yearly compounding', () => {
  const l = { ...loan, compounding: 'yearly' } as const
  it('adds unpaid interest to principal on the anniversary', () => {
    expect(loanStatus(l, [], '2027-01-14').principalDue).toBe(LAKH)
    expect(loanStatus(l, [], '2027-01-15')).toMatchObject({ principalDue: 1_24_000_00, interestDue: 0 })
    expect(loanStatus(l, [], '2027-07-15')).toMatchObject({ principalDue: 1_24_000_00, interestDue: 14_880_00 })
    expect(loanStatus(l, [], '2028-01-15')).toMatchObject({ principalDue: 1_53_760_00, interestEarned: 53_760_00 })
  })
  it('counts a payment made on the anniversary before compounding', () => {
    const paid: Payment[] = [{ kind: 'interest', amount: 24_000_00, date: '2027-01-15' }]
    expect(loanStatus(l, paid, '2027-01-15')).toMatchObject({ principalDue: LAKH, interestDue: 0 })
  })
  it('keeps advance interest as credit', () => {
    const paid: Payment[] = [{ kind: 'interest', amount: 30_000_00, date: '2026-02-15' }]
    expect(loanStatus(l, paid, '2027-01-15')).toMatchObject({ principalDue: LAKH, interestDue: -6_000_00 })
  })
})

describe('bad input', () => {
  it.each([
    ['fractional paise', () => loanStatus({ ...loan, principal: 10.5 }, [], '2026-02-15')],
    ['negative rate', () => monthlyInterest(LAKH, -1)],
    ['impossible date', () => loanStatus({ ...loan, startDate: '2026-02-30' }, [], '2026-03-15')],
    ['date before start', () => loanStatus(loan, [], '2026-01-01')],
    ['payment before start', () => loanStatus(loan, [{ kind: 'interest', amount: 1, date: '2026-01-01' }], '2026-02-15')],
    ['zero payment', () => loanStatus(loan, [{ kind: 'interest', amount: 0, date: '2026-02-01' }], '2026-02-15')],
    ['zero months', () => emi(LAKH, 1050, 0)],
  ])('rejects %s', (_, run) => expect(run).toThrow(RangeError))
})

describe('bank EMI', () => {
  it('matches the standard formula', () => {
    expect(emi(LAKH, 1050, 12)).toBe(8_814_86)
    expect(emi(12_000_00, 0, 12)).toBe(1_000_00)
  })
  it('repays exactly the principal', () => {
    const rows = emiSchedule(LAKH, 1050, 12)
    expect(rows).toHaveLength(12)
    expect(rows[0]).toMatchObject({ interest: 875_00, principal: 7_939_86 })
    expect(rows.reduce((sum, r) => sum + r.principal, 0)).toBe(LAKH)
    expect(rows.at(-1)!.balance).toBe(0)
  })
})
