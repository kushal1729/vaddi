import { emi, emiSchedule } from '@vaddi/engine'
import { expect, it } from 'vitest'
import { buildBook, type Raw } from './book'
import { duesAhead } from './dues-ahead'
import { bankRow, entry, lentRow, person, rawBook, sampleBook } from './sample-book'

const LAKH = 1_00_000_00
const book = (parts: Partial<Raw>, today = '2026-01-20') => buildBook(rawBook({ borrowers: [person('ravi')], ...parts }), today)
const lent = (more: Parameters<typeof lentRow>[2], parts: Partial<Raw> = {}, today?: string) => book({ loans: [lentRow('l1', 'ravi', more)], ...parts }, today)
const ahead = (b: ReturnType<typeof book>, until: string) => duesAhead(b, until).map((i) => [i.date, i.what, i.amount])

it('lists every month of both sides, and starts with what the book says is due next', () => {
  const b = book({ loans: [lentRow('l1', 'ravi')], bankLoans: [bankRow('gold')] })
  expect(ahead(b, '2026-04-10')).toEqual([
    ['2026-02-10', 'whatInterest', 875_00], ['2026-02-15', 'whatVaddi', 2_000_00],
    ['2026-03-10', 'whatInterest', 875_00], ['2026-03-15', 'whatVaddi', 2_000_00],
    ['2026-04-10', 'whatInterest', 875_00],
  ])
  expect(duesAhead(b, '2026-02-20')).toEqual(b.items)
})

it('shows late money once, under the day it was due, and later months as if it is paid today', () => {
  const b = sampleBook() // on 15 March Ravi owes one month and Lakshmi two, counting today
  expect(duesAhead(b, '2026-04-15').filter((i) => i.side === 'lent').map((i) => [i.name, i.date, i.amount])).toEqual([
    ['Lakshmi', '2026-02-15', 8_000_00], ['Ravi', '2026-03-15', 12_000_00], ['Ravi', '2026-04-15', 12_000_00], ['Lakshmi', '2026-04-15', 4_000_00],
  ])
})

it('takes off what was paid ahead, and follows a rate that changes later', () => {
  const b = lent({}, {
    entries: [entry('e1', { loan_id: 'l1' }, 'interest', 5_000_00, '2026-01-16')],
    rates: [{ id: 'r1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, annual_bps: 1200, changed_on: '2026-04-30', created_at: '' }],
  })
  // ₹5,000 covers February, March and half of April. From 30 April it is ₹1 vaddi: 15 days at ₹2, 15 at ₹1.
  expect(ahead(b, '2026-06-15')).toEqual([['2026-04-15', 'whatVaddi', 1_000_00], ['2026-05-15', 'whatVaddi', 1_500_00], ['2026-06-15', 'whatVaddi', 1_000_00]])
})

it('stops on the day the principal is to be back, with the last days counted the lender’s way', () => {
  const lender = { broken_month: 'half' } as Raw['lender']
  const b = lent({ ends_on: '2026-03-25', note_until: '2026-05-01' }, { lender })
  expect(ahead(b, '2027-01-01')).toEqual([
    ['2026-02-15', 'whatVaddi', 2_000_00], ['2026-03-15', 'whatVaddi', 2_000_00], ['2026-03-25', 'whatVaddi', 1_000_00], ['2026-03-25', 'whatPrincipalBack', LAKH],
    ['2026-05-01', 'noteEnds', 0],
  ])
  // Once that day has passed the principal is late, and vaddi goes on.
  expect(ahead(lent({ ends_on: '2026-02-10' }, {}, '2026-02-12'), '2026-03-15')).toEqual([['2026-02-10', 'whatPrincipalBack', LAKH], ['2026-02-15', 'whatVaddi', 2_000_00], ['2026-03-15', 'whatVaddi', 2_000_00]])
})

it('asks for the same vaddi in the month a compounding loan turns a year old', () => {
  const b = lent({ compounding: 'yearly', ends_on: '2028-01-15' }, {}, '2027-02-20') // last year’s ₹24,000 joined the principal
  const dues = ahead(b, '2028-06-01')
  expect(dues.slice(0, 2)).toEqual([['2027-02-15', 'whatVaddi', 2_480_00], ['2027-03-15', 'whatVaddi', 2_480_00]])
  expect(dues.slice(-3)).toEqual([['2027-12-15', 'whatVaddi', 2_480_00], ['2028-01-15', 'whatVaddi', 2_480_00], ['2028-01-15', 'whatPrincipalBack', 1_24_000_00]])
})

it('follows an EMI loan to its last instalment', () => {
  const monthly = emi(LAKH, 1050, 12)
  const loan = bankRow('home', { repayment: 'emi', emi_paise: monthly, emi_months: 12 })
  const all = duesAhead(book({ bankLoans: [loan] }), '2028-01-01')
  expect(all).toHaveLength(12)
  const last = emiSchedule(LAKH, 1050, 12).at(-1)!
  expect([all[0]!.amount, all.at(-1)!.date, all.at(-1)!.amount]).toEqual([monthly, '2027-01-10', Math.min(monthly, last.interest + last.principal)])
  // One missed, one paid ahead.
  expect(ahead(book({ bankLoans: [loan] }, '2026-02-12'), '2026-03-10')).toEqual([['2026-02-10', 'whatEmi', monthly], ['2026-03-10', 'whatEmi', monthly]])
  const two = [entry('e1', { bank_loan_id: 'home' }, 'principal', 2 * monthly, '2026-01-15', { is_emi: true })]
  expect(ahead(book({ bankLoans: [loan], entries: two }), '2026-04-10')).toEqual([['2026-04-10', 'whatEmi', monthly]])
})

it('asks for everything at the end of a loan repaid at once, and nothing on one that is over', () => {
  const bullet = bankRow('gold', { repayment: 'bullet', first_due_on: null, ends_on: '2026-07-10' })
  expect(ahead(book({ bankLoans: [bullet] }), '2027-01-01')).toEqual([['2026-07-10', 'whatFull', LAKH + 6 * 875_00]])
  expect(ahead(book({ bankLoans: [bullet] }), '2026-07-09')).toEqual([])
  const closed: Raw['closings'] = [{ id: 'c1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, reason: 'settled', closed_on: '2026-01-18', note: null, created_at: '' }]
  expect(ahead(lent({ note_until: '2029-01-15' }, { closings: closed }), '2030-01-01')).toEqual([])
})
