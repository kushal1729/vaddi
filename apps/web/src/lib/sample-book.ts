import { buildBook, type Entry, type Raw } from './book'

/** For tests: ₹8,00,000 lent at ₹2 vaddi against ₹10,00,000 borrowed at 10.5%, two months in. Ravi has paid once, Lakshmi never. */
export function sampleBook(today = '2026-03-15') {
  const base = { owner_id: 'me', created_at: '', notes: null }
  const loan = (id: string, borrower_id: string, principal_paise: number) => ({ ...base, id, borrower_id, principal_paise, annual_bps: 2400, start_date: '2026-01-15', compounding: 'none' })
  const paid: Entry = { id: 'e1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, kind: 'interest', amount_paise: 12_000_00, paid_on: '2026-02-15', note: null, created_at: '', payment_id: 'e1', is_emi: false }
  const raw: Raw = {
    borrowers: ['Ravi', 'Lakshmi'].map((name) => ({ ...base, id: name, name, phone: null })),
    loans: [loan('l1', 'Ravi', 6_00_000_00), loan('l2', 'Lakshmi', 2_00_000_00)],
    bankLoans: [{ ...base, id: 'gold', bank_name: 'Gold Bank', kind: 'gold', repayment: 'interest', principal_paise: 10_00_000_00, annual_bps: 1050, start_date: '2026-01-15', first_due_on: '2026-02-15', ends_on: null, emi_months: null, emi_paise: null }],
    rates: [], links: [], entries: [paid], reversals: [], documents: [],
  }
  return buildBook(raw, today)
}
