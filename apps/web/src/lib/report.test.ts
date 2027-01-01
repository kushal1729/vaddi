import { loanStatus } from '@vaddi/engine'
import { describe, expect, it } from 'vitest'
import { buildBook, type Raw } from './book'
import { brokenCount, financialStart, owedOn, statementOf, timeBetween, yearOf, yearReport, yearsOf } from './report'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'

const LAKH = 1_00_000_00
const april = financialStart('IN')
const closing = (loan_id: string, reason: string, closed_on: string): Raw['closings'][number] => ({ id: `c-${loan_id}`, owner_id: 'me', loan_id, bank_loan_id: null, reason, closed_on, note: null, created_at: '' })
const report = (raw: Raw, day: string, today = day, start = april) => yearReport(buildBook(raw, today), yearOf(day, start))

describe('years', () => {
  it('starts where the lender’s tax year starts', () => {
    expect(yearOf('2026-03-31', april)).toEqual({ name: '2025–26', from: '2025-04-01', to: '2026-03-31' })
    expect(yearOf('2026-04-01', april)).toEqual({ name: '2026–27', from: '2026-04-01', to: '2027-03-31' })
    expect(yearOf('2026-04-05', financialStart('GB'))).toMatchObject({ from: '2025-04-06', to: '2026-04-05' })
    expect(yearOf('2027-05-01', financialStart('ZA'))).toMatchObject({ from: '2027-03-01', to: '2028-02-29' })
    expect([financialStart('AU'), financialStart('NZ'), financialStart('US')]).toEqual(['07-01', '04-01', undefined])
    expect(yearOf('2026-12-31')).toEqual({ name: '2026', from: '2026-01-01', to: '2026-12-31' })
  })
  it('goes back to the first loan on either side', () => {
    const book = buildBook(rawBook({ borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi')], bankLoans: [bankRow('gold', { start_date: '2024-03-31', first_due_on: '2024-04-30' })] }), '2026-04-01')
    expect(yearsOf(book, april).map((y) => y.name)).toEqual(['2026–27', '2025–26', '2024–25', '2023–24'])
    expect(yearsOf(book).map((y) => y.name)).toEqual(['2026', '2025', '2024'])
    expect(yearsOf(buildBook(rawBook(), '2026-04-01'))).toHaveLength(1)
  })
})

describe('one year', () => {
  const raw = () => rawBook({
    borrowers: [person('a', { name: 'ravi' }), person('b', { name: 'ravi' })],
    loans: [lentRow('l1', 'a'), lentRow('l2', 'b', { number: 2, start_date: '2026-04-01' })],
    bankLoans: [bankRow('gold')],
    entries: [
      entry('e1', { loan_id: 'l1' }, 'interest', 2_000_00, '2026-03-31'),
      entry('e2', { loan_id: 'l1' }, 'interest', 2_100_00, '2026-04-01'),
      entry('e3', { loan_id: 'l1' }, 'principal', 40_000_00, '2026-04-01'),
      entry('e4', { bank_loan_id: 'gold' }, 'interest', 875_00, '2026-03-31'),
      entry('e5', { bank_loan_id: 'gold' }, 'principal', 10_000_00, '2026-04-30'),
      entry('e6', { loan_id: 'l1' }, 'interest', 5_00, '2026-04-02'),
    ],
    reversals: [{ entry_id: 'e6', reason: 'typo' }],
  })

  it('puts 31 March and 1 April in different years, and leaves reversed entries out', () => {
    const last = report(raw(), '2026-03-31', '2026-06-15'), next = report(raw(), '2026-04-01', '2026-06-15')
    expect(last.totals.lent).toEqual({ interest: 2_000_00, given: LAKH, returned: 0, letGo: 0, letGoPrincipal: 0, left: LAKH })
    expect(last.totals.bank).toMatchObject({ interest: 875_00, given: LAKH, returned: 0, left: LAKH })
    expect(next.totals.lent).toMatchObject({ interest: 2_100_00, given: LAKH, returned: 40_000_00, left: 1_60_000_00 })
    expect(next.totals.bank).toMatchObject({ interest: 0, given: 0, returned: 10_000_00, left: 90_000_00 })
  })

  it('keeps every loan on its own row, even when two people share a name', () => {
    const { lent } = report(raw(), '2026-04-01', '2026-06-15')
    expect(lent.map(({ loan, figures }) => [loan.number, loan.borrower.name, figures.interest])).toEqual([[1, 'Ravi', 2_100_00], [2, 'Ravi', 0]])
    expect(report(raw(), '2026-03-31', '2026-06-15').lent).toHaveLength(1) // the second loan did not exist yet
  })

  it('has a row for every month, which add up to the year, and none for months still to come', () => {
    const { months, totals, to } = report(raw(), '2026-04-01', '2026-06-15')
    expect(to).toBe('2026-06-15')
    expect(months.map((m) => [m.from, m.lent.interest, m.lent.returned, m.bank.returned])).toEqual([
      ['2026-04-01', 2_100_00, 40_000_00, 10_000_00], ['2026-05-01', 0, 0, 0], ['2026-06-01', 0, 0, 0],
    ])
    expect(months.reduce((sum, m) => sum + m.lent.interest, 0)).toBe(totals.lent.interest)
    expect(report(raw(), '2026-03-31', '2026-06-15').months).toHaveLength(12)
    // A year that starts on the 6th has months that start on the 6th.
    const british = report(raw(), '2026-04-05', '2026-06-15', financialStart('GB'))
    expect(british.months.map((m) => m.from).slice(-2)).toEqual(['2026-02-06', '2026-03-06'])
    expect(british.months.at(-1)!.lent.interest).toBe(4_100_00)
  })

  it('counts what a closed loan let go in the year it closed, and nothing after', () => {
    const r = raw()
    r.closings = [closing('l1', 'written_off', '2026-05-15')]
    const { totals, lent } = report(r, '2026-04-01', '2026-06-15')
    // ₹60,000 of the money, and the vaddi unpaid up to that day.
    expect(totals.lent).toMatchObject({ letGoPrincipal: 60_000_00, letGo: lent[0]!.loan.letGo, left: LAKH })
    expect(totals.lent.letGo).toBeGreaterThan(60_000_00)
    expect(report(r, '2026-03-31', '2026-06-15').totals.lent.letGo).toBe(0)
    const later = report(r, '2027-04-01', '2027-06-15')
    expect(later.lent.map(({ loan }) => loan.id)).toEqual(['l2'])
  })

  it('counts vaddi that joined the principal as vaddi once the money given is back', () => {
    const r = rawBook({
      borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi', { compounding: 'yearly' })],
      // ₹24,000 joins on 15 January 2027. All ₹1,24,000 comes back as principal, in two parts.
      entries: [entry('e1', { loan_id: 'l1' }, 'principal', 1_10_000_00, '2027-03-31'), entry('e2', { loan_id: 'l1' }, 'principal', 14_000_00, '2027-04-01')],
    })
    expect(report(r, '2027-03-31', '2027-05-01').totals.lent).toMatchObject({ returned: LAKH, interest: 10_000_00 })
    expect(report(r, '2027-04-01', '2027-05-01').totals.lent).toMatchObject({ returned: 0, interest: 14_000_00 })
    // Too much paid back on a simple loan is not vaddi. It is owed to the borrower.
    r.loans = [lentRow('l1', 'ravi')]
    expect(report(r, '2027-03-31', '2027-05-01').totals.lent).toMatchObject({ returned: 1_10_000_00, interest: 0 })
  })
})

describe('a statement', () => {
  const loanOf = (raw: Raw, today: string) => buildBook(raw, today).lent[0]!
  it('lists every entry with the principal left after it, and reversed ones without effect', () => {
    const r = rawBook({
      borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi')],
      entries: [
        entry('e1', { loan_id: 'l1' }, 'interest', 2_000_00, '2026-02-15', { payment_id: 'p1' }),
        entry('e2', { loan_id: 'l1' }, 'principal', 30_000_00, '2026-02-15', { payment_id: 'p1' }),
        entry('e3', { loan_id: 'l1' }, 'principal', 20_000_00, '2026-02-15'),
        entry('e4', { loan_id: 'l1' }, 'principal', 9_000_00, '2026-03-01'),
        entry('e5', { loan_id: 'l1' }, 'interest', 1_000_00, '2026-03-15'),
      ],
      reversals: [{ entry_id: 'e4', reason: 'typo' }],
    })
    const rows = statementOf(loanOf(r, '2026-04-01'), '2026-04-01')
    expect(rows.map((row) => [row.id, row.balance])).toEqual([['p1', 70_000_00], ['e3', 50_000_00], ['e4', 50_000_00], ['e5', 50_000_00]])
    expect(statementOf(loanOf(r, '2026-04-01'), '2026-02-28')).toHaveLength(2) // an earlier day leaves later entries out
  })

  it.each(['2026-01-15', '2024-02-29'])('shows the unpaid vaddi of a loan given on %s joining the principal each year', (start_date) => {
    const r = rawBook({
      borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi', { compounding: 'yearly', start_date })],
      entries: [entry('e1', { loan_id: 'l1' }, 'interest', 4_000_00, '2026-06-01'), entry('e2', { loan_id: 'l1' }, 'principal', 50_000_00, '2027-06-01')],
    })
    const loan = loanOf(r, '2028-05-01')
    const rows = statementOf(loan, '2028-05-01')
    expect(rows.filter((row) => row.joined > 0).length).toBeGreaterThanOrEqual(2)
    expect(rows.at(-1)!.balance).toBe(loanStatus(loan.terms, loan.payments, '2028-05-01').principalDue)
    if (start_date === '2026-01-15') expect(rows.slice(0, 2).map((row) => [row.date, row.joined, row.balance])).toEqual([['2026-06-01', 0, LAKH], ['2027-01-15', 20_000_00, 1_20_000_00]])
  })

  it('says what is owed on a day, and how the unfinished month was counted', () => {
    const loan = loanOf(rawBook({ borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi')] }), '2026-02-25')
    expect(owedOn(loan, '2026-02-25', 'days')).toEqual({ principal: LAKH, interest: 2_666_67, counted: 'days', ahead: 0 })
    expect(owedOn(loan, '2026-02-25', 'half')).toEqual({ principal: LAKH, interest: 3_000_00, counted: 'half', ahead: 0 })
    expect(owedOn(loan, '2026-03-05', 'half')).toMatchObject({ interest: 4_000_00, counted: 'full' })
    expect(owedOn(loan, '2026-03-15', 'full')).toMatchObject({ interest: 4_000_00, counted: null })
  })

  it('shows vaddi paid ahead, unless a custom has used it up', () => {
    const loan = loanOf(rawBook({ borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi')], entries: [entry('e1', { loan_id: 'l1' }, 'interest', 3_000_00, '2026-02-15')] }), '2026-02-25')
    expect(owedOn(loan, '2026-02-25', 'days')).toEqual({ principal: LAKH, interest: 0, counted: 'days', ahead: 333_33 })
    expect(owedOn(loan, '2026-02-25', 'full')).toEqual({ principal: LAKH, interest: 1_000_00, counted: 'full', ahead: 0 })
  })
})

it('counts time in full months and days of a 30-day month', () => {
  expect(timeBetween('2026-01-15', '2026-12-30')).toEqual({ months: 11, days: 15 })
  expect(timeBetween('2026-01-31', '2026-03-31')).toEqual({ months: 2, days: 0 })
  expect(timeBetween('2026-01-15', '2026-01-15')).toEqual({ months: 0, days: 0 })
  expect([brokenCount(0, 'full'), brokenCount(15, 'half'), brokenCount(16, 'half'), brokenCount(1, 'days')]).toEqual([null, 'half', 'full', 'days'])
})
