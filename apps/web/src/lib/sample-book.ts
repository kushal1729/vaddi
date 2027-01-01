import { buildBook, type Entry, type Raw } from './book'

/** Rows for tests, with every column filled in. Pass what the test is about. */
type Of<K extends 'borrowers' | 'loans' | 'bankLoans'> = Partial<Raw[K][number]>
const base = { owner_id: 'me', created_at: '', notes: null }
export const person = (id: string, more: Of<'borrowers'> = {}): Raw['borrowers'][number] => ({ ...base, id, name: id.toLowerCase(), phone: null, place: null, language: null, ...more })
export const lentRow = (id: string, borrower_id: string, more: Of<'loans'> = {}): Raw['loans'][number] => ({ ...base, id, borrower_id, number: 1, principal_paise: 1_00_000_00, annual_bps: 2400, start_date: '2026-01-15', compounding: 'none', ends_on: null, pledged: null, guarantor: null, note_until: null, deleted_at: null, ...more })
export const bankRow = (id: string, more: Of<'bankLoans'> = {}): Raw['bankLoans'][number] => ({ ...base, id, bank_name: 'Gold Bank', kind: 'gold', repayment: 'interest', principal_paise: 1_00_000_00, annual_bps: 1050, start_date: '2026-01-10', first_due_on: '2026-02-10', ends_on: null, emi_months: null, emi_paise: null, deleted_at: null, ...more })
export const entry = (id: string, loan: Partial<Entry>, kind: string, amount: number, paid_on: string, more: Partial<Entry> = {}): Entry =>
  ({ id, owner_id: 'me', loan_id: null, bank_loan_id: null, kind, amount_paise: amount, paid_on, note: null, created_at: '', payment_id: id, is_emi: false, mode: null, corrects_id: null, ...loan, ...more })
export const rawBook = (parts: Partial<Raw> = {}): Raw => ({ borrowers: [], photos: [], loans: [], bankLoans: [], rates: [], links: [], entries: [], reversals: [], closings: [], followUps: [], documents: [], lender: null, agreed: {}, ...parts })

/** ₹8,00,000 lent at ₹2 vaddi against ₹10,00,000 borrowed at 10.5%, two months in. Ravi has paid once, Lakshmi never. */
export const sampleRaw = (parts: Partial<Raw> = {}) => rawBook({
  borrowers: [person('Ravi'), person('Lakshmi')],
  loans: [lentRow('l1', 'Ravi', { principal_paise: 6_00_000_00 }), lentRow('l2', 'Lakshmi', { principal_paise: 2_00_000_00, number: 2 })],
  bankLoans: [bankRow('gold', { principal_paise: 10_00_000_00, start_date: '2026-01-15', first_due_on: '2026-02-15' })],
  entries: [entry('e1', { loan_id: 'l1' }, 'interest', 12_000_00, '2026-02-15')],
  ...parts,
})
export const sampleBook = (today = '2026-03-15') => buildBook(sampleRaw(), today)
