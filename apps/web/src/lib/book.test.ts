import { expect, it } from 'vitest'
import { buildBook, type Entry, type Raw } from './book'

const LAKH = 1_00_000_00
const base = { owner_id: 'me', created_at: '', notes: null }
const entry = (id: string, loan: Partial<Entry>, kind: string, amount: number, paid_on: string, extra: Partial<Entry> = {}): Entry =>
  ({ id, owner_id: 'me', loan_id: null, bank_loan_id: null, kind, amount_paise: amount, paid_on, note: null, created_at: '', payment_id: id, is_emi: false, ...loan, ...extra })

// A gold loan of ₹1,00,000 at 10.5%, lent to Ravi at ₹2 vaddi.
const raw = (): Raw => ({
  borrowers: [{ ...base, id: 'ravi', name: 'Ravi', phone: null }],
  loans: [{ ...base, id: 'l1', borrower_id: 'ravi', principal_paise: LAKH, annual_bps: 2400, start_date: '2026-01-15', compounding: 'none' }],
  bankLoans: [{ ...base, id: 'gold', bank_name: 'Gold Bank', kind: 'gold', repayment: 'interest', principal_paise: LAKH, annual_bps: 1050, start_date: '2026-01-10', first_due_on: '2026-02-10', ends_on: '2027-01-10', emi_months: null, emi_paise: null }],
  rates: [], links: [{ loan_id: 'l1', bank_loan_id: 'gold', owner_id: 'me', amount_paise: LAKH }],
  entries: [], reversals: [], documents: [],
})

it('shows what comes in, what goes to the bank and what is kept', () => {
  const book = buildBook(raw(), '2026-01-20')
  expect(book.totals).toMatchObject({ comesIn: 2_000_00, goesOut: 875_00, charged: 875_00, lentPrincipal: LAKH, owedPrincipal: LAKH })
  expect(book.lent[0]!.keeps).toBe(1_125_00)
  expect(book.bank[0]!.free).toBe(0)
  expect(book.items).toEqual([
    { id: 'gold', side: 'owe', name: 'Gold Bank', what: 'whatInterest', date: '2026-02-10', amount: 875_00 },
    { id: 'l1', side: 'lent', name: 'Ravi', what: 'whatVaddi', date: '2026-02-15', amount: 2_000_00 },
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
