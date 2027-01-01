import { expect, it, vi } from 'vitest'
import { buildBook, type Raw } from './book'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'

const LAKH = 1_00_000_00
// A gold loan of ₹1,00,000 at 10.5%, lent to Ravi at ₹2 vaddi.
const raw = (): Raw => rawBook({
  borrowers: [person('ravi')], loans: [lentRow('l1', 'ravi')], bankLoans: [bankRow('gold', { ends_on: '2027-01-10' })],
  links: [{ loan_id: 'l1', bank_loan_id: 'gold', owner_id: 'me', amount_paise: LAKH }],
})

it('shows what comes in, what goes to the bank and what is kept', () => {
  const book = buildBook(raw(), '2026-01-20')
  expect(book.totals).toMatchObject({ comesIn: 2_000_00, goesOut: 875_00, charged: 875_00, lentPrincipal: LAKH, owedPrincipal: LAKH })
  expect(book.lent[0]!.keeps).toBe(1_125_00)
  expect(book.bank[0]!.free).toBe(0)
  expect(book.items).toEqual([
    { id: 'gold', side: 'owe', name: 'Gold Bank', what: 'whatInterest', date: '2026-02-10', amount: 875_00 },
    { id: 'l1', side: 'lent', name: 'Ravi', number: 1, what: 'whatVaddi', date: '2026-02-15', amount: 2_000_00 },
  ])
})

it('puts late money first and clears it when paid', () => {
  const r = raw()
  expect(buildBook(r, '2026-04-01').items[0]).toMatchObject({ id: 'gold', date: '2026-02-10', amount: 2 * 875_00 })
  r.entries = [entry('e1', { bank_loan_id: 'gold' }, 'interest', 2 * 875_00, '2026-04-01')]
  expect(buildBook(r, '2026-04-01').items.find((i) => i.id === 'gold')).toMatchObject({ date: '2026-04-10', amount: 875_00 })
})

it('warns two months before a gold loan must be renewed', () => {
  const principal = (today: string) => buildBook(raw(), today).items.find((i) => i.what === 'whatPrincipal')
  expect(principal('2026-11-09')).toBeUndefined()
  expect(principal('2026-11-10')).toMatchObject({ date: '2027-01-10', amount: LAKH })
})

it('frees bank money once the borrower returns it, unless that payment is reversed', () => {
  const r = raw()
  r.entries = [entry('e1', { loan_id: 'l1' }, 'principal', LAKH, '2026-01-15')]
  expect(buildBook(r, '2026-01-15')).toMatchObject({ bank: [{ free: LAKH }], lent: [{ settled: true }] })
  r.reversals = [{ entry_id: 'e1', reason: 'typo' }]
  expect(buildBook(r, '2026-01-15')).toMatchObject({ bank: [{ free: 0 }], lent: [{ settled: false, lines: [{ reversed: 'typo' }] }] })
})

it('treats an EMI as one line, and extra principal does not hide a missed EMI', () => {
  const r = raw()
  Object.assign(r.bankLoans[0]!, { repayment: 'emi', emi_paise: 8_814_86, emi_months: 12, ends_on: null })
  r.entries = [
    entry('e1', { bank_loan_id: 'gold' }, 'interest', 875_00, '2026-02-10', { payment_id: 'p1', is_emi: true }),
    entry('e2', { bank_loan_id: 'gold' }, 'principal', 7_939_86, '2026-02-10', { payment_id: 'p1', is_emi: true }),
    entry('e3', { bank_loan_id: 'gold' }, 'principal', 20_000_00, '2026-02-20'),
  ]
  const [gold] = buildBook(r, '2026-03-12').bank
  expect(gold).toMatchObject({ emisPaid: 1, monthly: 8_814_86, dues: { overdue: 8_814_86, since: '2026-03-10' } })
  expect(gold!.lines).toHaveLength(2)
  expect(gold!.lines[0]).toMatchObject({ interest: 875_00, principal: 7_939_86, entryIds: ['e1', 'e2'] })
})

it('keeps one history of both sides, newest first', () => {
  const r = raw()
  r.entries = [entry('e1', { loan_id: 'l1' }, 'interest', 2_000_00, '2026-02-15'), entry('e2', { bank_loan_id: 'gold' }, 'interest', 875_00, '2026-02-15')]
  expect(buildBook(r, '2026-02-20').history.map((h) => [h.name, h.what, h.cashIn, h.amount])).toEqual([
    ['Gold Bank', 'interest', false, 875_00], ['Ravi', 'interest', true, 2_000_00],
    ['Ravi', 'loan', false, LAKH], ['Gold Bank', 'loan', true, LAKH],
  ])
})

it('tracks each month, and this month against what falls due in it', () => {
  const r = raw()
  r.entries = [
    entry('e1', { loan_id: 'l1' }, 'interest', 1_500_00, '2026-02-16'),
    entry('e2', { loan_id: 'l1' }, 'principal', 40_000_00, '2026-02-16'),
    entry('e3', { loan_id: 'l1' }, 'interest', 9_00, '2026-02-16'),
  ]
  r.reversals = [{ entry_id: 'e3', reason: 'typo' }]
  const { months, progress } = buildBook(r, '2026-02-20')
  expect(months.map((m) => m.month)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02'])
  expect(months.slice(-3)).toEqual([
    { month: '2025-12', collected: 0, paid: 0, lent: 0, owed: 0 },
    { month: '2026-01', collected: 0, paid: 0, lent: LAKH, owed: LAKH },
    { month: '2026-02', collected: 1_500_00, paid: 0, lent: 60_000_00, owed: LAKH },
  ])
  expect(progress).toEqual({ collected: 1_500_00, toCollect: 2_000_00, paid: 0, toPay: 875_00 })
  expect(buildBook(r, '2027-06-20').months).toHaveLength(12)
})

it('keeps two people with one name apart, and each loan its own record', () => {
  const r = raw()
  r.borrowers = [person('a', { name: 'ravi' }), person('b', { name: 'ravi' })]
  r.loans = [lentRow('l1', 'a', { number: 1 }), lentRow('l2', 'a', { number: 2 }), lentRow('l3', 'b', { number: 3 })]
  r.entries = [entry('e1', { loan_id: 'l1' }, 'interest', 2_000_00, '2026-02-15')]
  const book = buildBook(r, '2026-03-20')
  expect(book.people.map((p) => [p.id, p.name, p.loanCount, p.principalOut])).toEqual([['a', 'Ravi', 2, 2 * LAKH], ['b', 'Ravi', 1, LAKH]])
  expect(book.lent.map((l) => [l.number, l.dues.overdue])).toEqual([[1, 2_000_00], [2, 4_000_00], [3, 4_000_00]]) // one loan's payment never pays another
  expect(book.items.filter((i) => i.side === 'lent').map((i) => i.number).sort()).toEqual([1, 2, 3])
})

it('stops a closed loan on its last day, and lets go of what was left', () => {
  const r = raw()
  r.entries = [entry('e1', { loan_id: 'l1' }, 'principal', LAKH, '2026-03-15'), entry('e2', { loan_id: 'l1' }, 'interest', 3_900_00, '2026-03-15')]
  expect(buildBook(r, '2026-06-01').lent[0]).toMatchObject({ settled: false, vaddiOut: 100_00 })
  r.closings = [{ id: 'c1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, reason: 'settled', closed_on: '2026-03-15', note: null, created_at: '' }]
  const book = buildBook(r, '2026-06-01')
  expect(book.lent[0]).toMatchObject({ settled: true, vaddiOut: 0, letGo: 100_00, monthly: 0 })
  expect(book.totals).toMatchObject({ lentPrincipal: 0, lentInterest: 0, comesIn: 0 })
  expect(book.items.some((i) => i.side === 'lent')).toBe(false)
  expect(book.history[0]).toMatchObject({ what: 'closed', cashIn: null, amount: 100_00 })
})

it('counts what was let go by the lender’s own rule for a broken month, as the closing form did', () => {
  const r = raw()
  r.closings = [{ id: 'c1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, reason: 'settled', closed_on: '2026-05-05', note: null, created_at: '' }]
  expect(buildBook(r, '2026-06-01').lent[0]!.letGo).toBe(LAKH + 7_333_33)
  r.lender = { owner_id: 'me', country: 'IN', time_zone: 'Asia/Kolkata', broken_month: 'full' } as typeof r.lender
  expect(buildBook(r, '2026-06-01').lent[0]!.letGo).toBe(LAKH + 8_000_00)
})

it('counts money lost as gone, and holds the person’s score down', () => {
  const r = raw()
  r.closings = [{ id: 'c1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, reason: 'written_off', closed_on: '2026-05-15', note: null, created_at: '' }]
  const book = buildBook(r, '2026-06-01')
  expect(book.lent[0]).toMatchObject({ letGo: LAKH + 8_000_00, principalOut: 0 })
  expect(book.months.map((m) => [m.month, m.lent]).slice(-3)).toEqual([['2026-04', LAKH], ['2026-05', 0], ['2026-06', 0]])
  expect(book.people[0]!.score).toMatchObject({ cap: 'lost', score: expect.any(Number) })
})

it('asks for the principal on the agreed day', () => {
  const r = raw()
  r.loans = [lentRow('l1', 'ravi', { ends_on: '2026-07-15' })]
  const back = (today: string) => buildBook(r, today).items.find((i) => i.what === 'whatPrincipalBack')
  expect(back('2026-06-14')).toBeUndefined()
  expect(back('2026-06-20')).toMatchObject({ date: '2026-07-15', amount: LAKH })
  expect(back('2026-08-01')).toMatchObject({ date: '2026-07-15' }) // still asked for once it is late
})

it('charges the new vaddi from the day it changed', () => {
  const r = raw()
  r.rates = [{ id: 'r1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, annual_bps: 1200, changed_on: '2026-03-15', created_at: '' }]
  expect(buildBook(r, '2026-03-14').lent[0]).toMatchObject({ rate: 2400, monthly: 2_000_00 })
  expect(buildBook(r, '2026-04-15').lent[0]).toMatchObject({ rate: 1200, monthly: 1_000_00, vaddiOut: 5_000_00 })
})

it('leaves out a loan it cannot work out, says so, and still opens the rest', () => {
  const complaint = vi.spyOn(console, 'error').mockImplementation(() => {})
  const r = raw()
  const good = buildBook(r, '2026-04-01')
  r.borrowers.push(person('asha'))
  r.loans.push(lentRow('l2', 'asha', { ends_on: '20266-01-01' }), lentRow('l3', 'asha', { start_date: 'infinity' }), lentRow('l4', 'asha', { principal_paise: 0.5 }))
  r.bankLoans.push(bankRow('odd', { first_due_on: '20266-01-01' }))
  r.links.push({ loan_id: 'l2', bank_loan_id: 'gold', owner_id: 'me', amount_paise: 1 }, { loan_id: 'l1', bank_loan_id: 'odd', owner_id: 'me', amount_paise: 1 })
  const book = buildBook(r, '2026-04-01')
  expect(book.leftOut).toEqual([{ id: 'l2', name: 'Asha' }, { id: 'l3', name: 'Asha' }, { id: 'l4', name: 'Asha' }, { id: 'odd', name: 'Gold Bank' }])
  expect([book.totals, book.items, book.history, book.months]).toEqual([good.totals, good.items, good.history, good.months])
  expect(good.leftOut).toEqual([])
  complaint.mockRestore()
})
