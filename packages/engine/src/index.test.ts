import { describe, expect, it } from 'vitest'
import {
  addMonths, emi, emiDues, emiSchedule, interestDues, LARGEST, loanStatus, monthlyInterest, principalOn, rateOn, settlement, splitPayment, vaddiToAnnualBps, type Payment, monthsToZero, project, vaddiToCover, vaddiToReachZero, type Position,
} from './index'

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
  it('stops growing at the largest loan, however old and however dear it is', () => {
    const { principalDue, interestDue } = loanStatus({ ...l, annualBps: 100_000, startDate: '1950-01-15' }, [], '2026-01-15')
    expect(principalDue).toBe(LARGEST)
    expect(Number.isSafeInteger(interestDue) && interestDue > 0).toBe(true)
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

describe('a floating rate', () => {
  const bank = { principal: LAKH, annualBps: 1200, startDate: '2026-01-01', compounding: 'none', rateChanges: [{ date: '2026-03-01', annualBps: 900 }] } as const
  const terms = { ...bank, rateChanges: [...bank.rateChanges] }
  it('applies from its day onwards', () => {
    expect(loanStatus(terms, [], '2026-03-01').interestDue).toBe(2_000_00)
    expect(loanStatus(terms, [], '2026-05-01').interestDue).toBe(2_000_00 + 1_500_00)
    expect([rateOn(terms, '2026-02-28'), rateOn(terms, '2026-03-01')]).toEqual([1200, 900])
  })
})

describe('monthly interest dues', () => {
  it('has nothing due before the first month ends', () => {
    expect(interestDues(loan, [], '2026-02-14')).toEqual({ overdue: 0, since: null, next: { date: '2026-02-15', amount: 2_000_00 } })
  })
  it('counts a due date as due on the day itself', () => {
    expect(interestDues(loan, [], '2026-02-15')).toEqual({ overdue: 2_000_00, since: '2026-02-15', next: { date: '2026-03-15', amount: 2_000_00 } })
  })
  it('adds up missed months and says since when', () => {
    expect(interestDues(loan, [], '2026-04-20')).toMatchObject({ overdue: 6_000_00, since: '2026-02-15' })
    const paid: Payment[] = [{ kind: 'interest', amount: 2_500_00, date: '2026-04-18' }]
    expect(interestDues(loan, paid, '2026-04-20')).toMatchObject({ overdue: 3_500_00, since: '2026-03-15' })
  })
  it('takes advance interest off the next month', () => {
    const paid: Payment[] = [{ kind: 'interest', amount: 2_500_00, date: '2026-02-16' }]
    expect(interestDues(loan, paid, '2026-02-20')).toEqual({ overdue: 0, since: null, next: { date: '2026-03-15', amount: 1_500_00 } })
  })
  it('charges the next month for what was really out each day', () => {
    const paid: Payment[] = [{ kind: 'interest', amount: 2_000_00, date: '2026-02-15' }, { kind: 'principal', amount: LAKH / 2, date: '2026-03-01' }]
    expect(interestDues(loan, paid, '2026-03-02').next).toEqual({ date: '2026-03-15', amount: Math.round((2_000_00 * 16 + 1_000_00 * 14) / 30) })
    expect(interestDues({ ...loan, rateChanges: [{ date: '2026-03-01', annualBps: 1200 }] }, [paid[0]!], '2026-02-16').next!.amount).toBe(Math.round((2_000_00 * 16 + 1_000_00 * 14) / 30))
  })
  it('does not ask again for interest that has joined the principal', () => {
    const yearly = { ...loan, compounding: 'yearly' as const }
    expect(interestDues(yearly, [], '2026-12-20')).toMatchObject({ overdue: 22_000_00, next: { date: '2027-01-15', amount: 2_000_00 } })
    expect(interestDues(yearly, [], '2027-01-20')).toEqual({ overdue: 0, since: null, next: { date: '2027-02-15', amount: 2_480_00 } })
  })
  it('asks for nothing more once the principal is back', () => {
    const paid: Payment[] = [{ kind: 'interest', amount: 2_000_00, date: '2026-02-15' }, { kind: 'principal', amount: LAKH, date: '2026-02-15' }]
    expect(interestDues(loan, paid, '2026-06-01')).toEqual({ overdue: 0, since: null, next: null })
  })
  it('keeps the last day of short months', () => {
    expect([addMonths('2026-01-31', 1), addMonths('2026-01-31', 2), addMonths('2026-11-30', 3)]).toEqual(['2026-02-28', '2026-03-31', '2027-02-28'])
    expect(interestDues({ ...loan, startDate: '2026-01-31' }, [], '2026-02-28').since).toBe('2026-02-28')
  })
  it('agrees with the calendar on every day of a leap cycle, forwards and backwards', () => {
    for (let day = Date.UTC(1999, 0, 1); day < Date.UTC(2004, 0, 1); day += 86_400_000) {
      const date = new Date(day)
      for (const months of [-1200, -13, -1, 0, 1, 11, 12, 25, 1200]) {
        const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
        const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
        first.setUTCDate(Math.min(date.getUTCDate(), last))
        if (addMonths(date.toISOString().slice(0, 10), months) !== first.toISOString().slice(0, 10)) throw new Error(`${date.toISOString()} and ${months} months`)
      }
    }
  })
})

describe('EMI dues', () => {
  const plan = { emi: 10_000_00, months: 12, firstDue: '2026-02-05' }
  it('counts missed instalments', () => {
    expect(emiDues(plan, 0, LAKH, '2026-02-04')).toEqual({ overdue: 0, since: null, next: { date: '2026-02-05', amount: 10_000_00 } })
    expect(emiDues(plan, 10_000_00, LAKH, '2026-04-05')).toEqual({ overdue: 20_000_00, since: '2026-03-05', next: { date: '2026-05-05', amount: 10_000_00 } })
  })
  it('never asks for more than is owed', () => {
    expect(emiDues(plan, 0, 4_000_00, '2026-02-05')).toEqual({ overdue: 4_000_00, since: '2026-02-05', next: null })
    expect(emiDues(plan, 10_000_00, 0, '2026-06-01')).toEqual({ overdue: 0, since: null, next: null })
  })
  it('stops after the last instalment', () => {
    expect(emiDues(plan, 11 * 10_000_00, LAKH, '2028-01-01')).toMatchObject({ overdue: 10_000_00, since: '2027-01-05', next: null })
  })
})

it('splits a payment into interest first, then principal', () => {
  expect(splitPayment(875_00, 8_814_86)).toEqual({ interest: 875_00, principal: 7_939_86 })
  expect(splitPayment(875_00, 500_00)).toEqual({ interest: 500_00, principal: 0 })
  expect(splitPayment(-50, 100)).toEqual({ interest: 0, principal: 100 })
})

describe('looking ahead', () => {
  const rupees = (n: number) => n * 100
  // Owes 10 lakh at 10.5% (₹8,750 a month) but has lent only 8 lakh, at ₹2 vaddi (₹16,000 a month).
  const now: Position = {
    lent: [{ principal: rupees(8_00_000), annualBps: 2400 }], vaddiDue: 0, cash: 0,
    debts: [{ principal: rupees(10_00_000), annualBps: 1050, interestDue: 0, emi: 0, paysInterest: true }],
  }

  it('finds when the interest difference closes the gap', () => {
    // ₹2,00,000 short, ₹7,250 kept a month: 27.6 months.
    expect(project(now, 1)[0]!.net).toBe(rupees(-2_00_000))
    expect(project(now, 1, { spend: rupees(5_000) })[1]).toMatchObject({ vaddi: rupees(16_000), cash: rupees(2_250), net: rupees(-1_97_750) })
    expect(project(now, 1)[1]).toMatchObject({ vaddi: rupees(16_000), bankInterest: rupees(8_750), cash: rupees(7_250), net: rupees(-1_92_750) })
    expect(monthsToZero(now)).toBe(28)
  })

  it('gets there sooner by repaying the bank, and later when less vaddi comes in', () => {
    expect(monthsToZero(now, { repay: true })).toBe(25)
    expect(monthsToZero(now, { collected: 80 })).toBe(50) // ₹12,800 less ₹8,750
    expect(monthsToZero(now, { collected: 50 })).toBeNull() // ₹8,000 never covers ₹8,750
  })

  it('is already there when more is lent than owed', () => {
    expect(monthsToZero({ ...now, debts: [] })).toBe(0)
  })

  it('finds the vaddi that covers the bank, and the vaddi that balances in a year', () => {
    expect(vaddiToCover(now)).toBe(110) // ₹8,750 on 8 lakh is ₹1.09375, so ₹1.10
    const vaddi = vaddiToReachZero(now, 12)!
    const at = (v: number) => monthsToZero({ ...now, lent: [{ principal: rupees(8_00_000), annualBps: v * 12 }] })
    expect(vaddi).toBe(318) // (2,00,000 / 12 + 8,750) on 8 lakh is ₹3.177
    expect(at(vaddi)).toBe(12)
    expect(at(vaddi - 1)).toBe(13)
    expect(vaddiToReachZero({ ...now, lent: [] }, 12)).toBeNull()
  })

  it('an EMI moves money from cash to the loan without changing the net, except for interest', () => {
    const emi = 8_884_88
    const [start, first] = project({ lent: [], vaddiDue: 0, cash: 0, debts: [{ principal: rupees(1_00_000), annualBps: 1200, interestDue: 0, emi, paysInterest: true }] }, 13)
    expect(first).toMatchObject({ cash: -emi, owed: rupees(1_00_000) - (emi - rupees(1_000)) })
    expect(first!.net - start!.net).toBe(-rupees(1_000))
    expect(project({ lent: [], vaddiDue: 0, cash: 0, debts: [{ principal: rupees(1_00_000), annualBps: 1200, interestDue: 0, emi, paysInterest: true }] }, 13).at(-1)!.owed).toBe(0)
  })

  it('lets interest pile up on a loan repaid all at the end', () => {
    expect(project({ lent: [], vaddiDue: 0, cash: 0, debts: [{ principal: rupees(1_00_000), annualBps: 1200, interestDue: 0, emi: 0, paysInterest: false }] }, 12).at(-1)).toMatchObject({ cash: 0, owed: rupees(1_12_000) })
  })
})

describe('settlement', () => {
  const at = (date: string, broken?: 'days' | 'half' | 'full') => settlement(loan, [{ kind: 'interest', amount: 2_000_00, date: '2026-02-15' }], date, broken)
  it('charges a broken month by its days, as half or as a whole month', () => {
    // ₹2,000 a month: five days into the second month, then twenty.
    expect([at('2026-02-20'), at('2026-02-20', 'half'), at('2026-02-20', 'full')].map((s) => s.interest)).toEqual([333_33, 1_000_00, 2_000_00])
    expect([at('2026-03-05'), at('2026-03-05', 'half'), at('2026-03-05', 'full')].map((s) => s.interest)).toEqual([1_333_33, 2_000_00, 2_000_00])
    expect(at('2026-02-20').principal).toBe(LAKH)
  })
  it('adds nothing on the day a month ends', () => {
    expect(at('2026-03-15', 'full').interest).toBe(2_000_00)
    expect(at('2026-02-15', 'full').interest).toBe(0)
  })
})

it('knows the principal on any day without working out the interest', () => {
  const payments: Payment[] = [{ kind: 'principal', amount: 10_000_00, date: '2026-06-01' }, { kind: 'interest', amount: 5_000_00, date: '2026-07-01' }, { kind: 'principal', amount: 20_000_00, date: '2027-03-01' }]
  for (const compounding of ['none', 'yearly'] as const)
    for (const date of ['2026-01-15', '2026-05-31', '2026-06-01', '2027-01-14', '2027-01-15', '2027-03-01', '2028-02-01'])
      expect(principalOn({ ...loan, compounding }, payments, date)).toBe(loanStatus({ ...loan, compounding }, payments, date).principalDue)
})
