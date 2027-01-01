import { bankRow, entry, lentRow, person, rawBook } from '@/lib/sample-book'

export const today = '2026-12-15'
const paid = (loan: string, amount: number, from: number, to: number, day: string) =>
  Array.from({ length: to - from + 1 }, (_, i) => entry(`${loan}-${from + i}`, { loan_id: loan }, 'interest', amount, `2026-${String(from + i).padStart(2, '0')}-${day}`))

/** Made-up people only. Two share a name, two are late, one has closed; one bank wants interest each month and the other an EMI. */
export const madeUp = rawBook({
  borrowers: [
    person('ravi', { name: 'ravi kumar', place: 'guntur' }), person('lakshmi', { name: 'lakshmi devi', place: 'guntur' }), person('suresh', { name: 'suresh reddy', place: 'nellore' }),
    person('other', { name: 'ravi kumar', place: 'tenali' }), person('fatima', { name: 'fatima begum', place: 'kurnool' }), person('mohan', { name: 'mohan das' }),
  ],
  loans: [
    lentRow('l1', 'ravi', { principal_paise: 6_00_000_00, start_date: '2026-01-10', number: 1 }),
    lentRow('l2', 'lakshmi', { principal_paise: 2_00_000_00, start_date: '2026-06-05', number: 2 }),
    lentRow('l3', 'suresh', { principal_paise: 1_50_000_00, annual_bps: 3600, start_date: '2026-03-01', number: 3 }),
    lentRow('l4', 'other', { principal_paise: 50_000_00, annual_bps: 3000, start_date: '2026-09-12', number: 4 }),
    lentRow('l5', 'fatima', { principal_paise: 3_00_000_00, annual_bps: 1800, start_date: '2026-02-02', number: 5 }),
    lentRow('l6', 'mohan', { principal_paise: 1_00_000_00, start_date: '2026-01-05', number: 6 }),
  ],
  bankLoans: [
    bankRow('gold', { bank_name: 'Canara Bank', principal_paise: 10_00_000_00, start_date: '2026-01-08', first_due_on: '2026-02-08' }),
    bankRow('home', { bank_name: 'Union Bank', kind: 'home', repayment: 'emi', principal_paise: 5_00_000_00, annual_bps: 900, start_date: '2026-01-05', first_due_on: '2026-02-05', emi_months: 60, emi_paise: 10_379_00 }),
  ],
  entries: [
    ...paid('l1', 12_000_00, 2, 12, '10'), ...paid('l2', 4_000_00, 7, 9, '05'), ...paid('l3', 4_500_00, 4, 10, '01'), ...paid('l4', 1_250_00, 10, 12, '12'), ...paid('l5', 4_500_00, 3, 12, '02'),
    ...paid('l6', 2_000_00, 2, 5, '05'), entry('l6-back', { loan_id: 'l6' }, 'principal', 1_00_000_00, '2026-05-05'),
    ...Array.from({ length: 11 }, (_, i) => entry(`gold-${i}`, { bank_loan_id: 'gold' }, 'interest', 8_750_00, `2026-${String(i + 2).padStart(2, '0')}-08`)),
    ...Array.from({ length: 11 }, (_, i) => [
      entry(`home-i${i}`, { bank_loan_id: 'home' }, 'interest', 3_300_00, `2026-${String(i + 2).padStart(2, '0')}-05`, { payment_id: `home-${i}`, is_emi: true }),
      entry(`home-p${i}`, { bank_loan_id: 'home' }, 'principal', 7_079_00, `2026-${String(i + 2).padStart(2, '0')}-05`, { payment_id: `home-${i}`, is_emi: true }),
    ]).flat(),
  ],
})
