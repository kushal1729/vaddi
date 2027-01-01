import { addMonths, emi, emiSchedule, monthlyInterest } from '@vaddi/engine'
import type { Entry, Raw } from './book'
import { lakhs, setPlace, today, type Place } from './place'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'
import { TERMS_VERSION } from './terms'

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)

/** A made-up lender's book, kept for a year and a half up to today, for visitors to look around in. No phone numbers: a real one could belong to somebody. */
export function demoRaw(place: Place): Raw {
  setPlace(place)
  const day = today()
  const unit = lakhs.has(place.country) ? 1000_00 : 100_00
  const from = (months: number, days: number) => addDays(addMonths(day, -months), days)

  const loans: Raw['loans'] = []
  const entries: Entry[] = []
  const pay = (loan: Partial<Entry>, kind: string, amount: number, on: string, payment_id: string, more: Partial<Entry> = {}) => {
    if (on <= day) entries.push(entry(`e${entries.length}`, loan, kind, amount, on, { payment_id, mode: (['cash', 'upi', 'bank'] as const)[entries.length % 3], ...more }))
  }
  /** Each month's vaddi on what is still owed, paid so many days late. Null is a month not paid. `back` is principal returned with a month's vaddi. */
  function lend(id: string, who: string, amount: number, vaddi: number, start: string, late: (number | null)[], back: Record<number, number> = {}, more: Partial<Raw['loans'][number]> = {}) {
    const annual_bps = vaddi * 1200
    loans.push(lentRow(id, who, { number: loans.length + 1, principal_paise: amount * unit, annual_bps, start_date: start, ...more }))
    let left = amount * unit
    late.forEach((days, i) => {
      if (days === null) return
      const on = addDays(addMonths(start, i + 1), days)
      pay({ loan_id: id }, 'interest', monthlyInterest(left, annual_bps), on, `${id}-${i}`)
      if (!back[i]) return
      pay({ loan_id: id }, 'principal', back[i] * unit, on, `${id}-${i}`)
      left -= back[i] * unit
    })
  }
  const onTime = (months: number) => Array<number>(months).fill(0)

  lend('shop', 'ravi', 300, 2, from(14, -9), [0, 0, 2, ...onTime(11)], { 6: 50, 11: 50 })
  lend('house', 'lakshmi', 500, 1.75, from(11, -3), onTime(11))
  lend('van', 'mary', 250, 2, from(10, 0), onTime(8), { 7: 250 })
  lend('school', 'imran', 150, 2, from(9, -16), [4, 0, 6, 0, 3, 0, 0, 5, 0])
  lend('stall', 'anita', 60, 3, from(7, -2), [0, 0, 8, 0, null, null, null], {}, { pledged: 'Gold chain, 24 g' })
  lend('tools', 'other ravi', 80, 2.5, from(5, -12), [0, 0, 0, null, null])
  lend('field', 'venkat', 400, 2, from(2, 5), [0], {}, { ends_on: from(-1, 5), guarantor: 'Suresh Rao', note_until: from(-2, 0) })
  lend('wedding', 'lakshmi', 100, 2, from(1, 8), [])

  const gold = bankRow('gold', { bank_name: 'Sample Gold Finance', principal_paise: 600 * unit, start_date: from(14, -10), first_due_on: from(13, -10), ends_on: from(-1, 14) })
  const plan = { principal: 900 * unit, bps: 875, months: 120 }
  const home = bankRow('home', {
    bank_name: 'Sample Home Bank', kind: 'home', repayment: 'emi', principal_paise: plan.principal, annual_bps: plan.bps,
    start_date: from(18, 6), first_due_on: from(17, 6), emi_months: plan.months, emi_paise: emi(plan.principal, plan.bps, plan.months),
  })
  for (let i = 0; i < 14; i++) pay({ bank_loan_id: gold.id }, 'interest', monthlyInterest(gold.principal_paise, gold.annual_bps), addMonths(gold.first_due_on!, i), `gold-${i}`)
  emiSchedule(plan.principal, plan.bps, plan.months).slice(0, 18).forEach((due, i) => {
    const on = addMonths(home.first_due_on!, i)
    pay({ bank_loan_id: home.id }, 'interest', due.interest, on, `home-${i}`, { is_emi: true })
    pay({ bank_loan_id: home.id }, 'principal', due.principal, on, `home-${i}`, { is_emi: true })
  })
  entries.sort((a, b) => a.paid_on.localeCompare(b.paid_on))

  const link = (loan_id: string, bank_loan_id: string, amount: number) => ({ loan_id, bank_loan_id, amount_paise: amount * unit, owner_id: 'me' })
  const followUp = (id: string, loan_id: string, kind: string, daysAgo: number, promised_on: string | null = null) =>
    ({ id, loan_id, kind, promised_on, note: null, owner_id: 'me', created_at: `${addDays(day, -daysAgo)}T10:00:00Z` })
  return rawBook({
    borrowers: [
      person('ravi', { name: 'ravi kumar', place: 'Market Street' }), person('lakshmi', { name: 'lakshmi devi', place: 'Lake View' }),
      person('mary', { name: 'mary thomas' }), person('imran', { name: 'imran shaikh' }), person('anita', { name: 'anita sharma', language: place.country === 'IN' ? 'te' : null }), // messages go out in the borrower's own language
      person('other ravi', { name: 'ravi kumar', place: 'Station Road' }), person('venkat', { name: 'venkat rao' }),
    ],
    loans, entries, bankLoans: [home, gold],
    links: [link('house', 'gold', 400), link('stall', 'gold', 60), link('tools', 'gold', 80), link('shop', 'home', 300), link('field', 'home', 400), link('wedding', 'home', 100)],
    closings: [{ id: 'van-closed', loan_id: 'van', bank_loan_id: null, closed_on: from(2, 0), reason: 'settled', note: null, owner_id: 'me', created_at: '' }],
    followUps: [followUp('f1', 'stall', 'reminder', 40), followUp('f2', 'stall', 'call', 18), followUp('f3', 'stall', 'promise', 12, addDays(day, -4)), followUp('f4', 'tools', 'promise', 1, addDays(day, 3))],
    lender: { owner_id: 'me', ...place, broken_month: 'days', business: 'Sample Lending', phone: null, address: null, licence_no: null, licence_until: null, most_vaddi: null, updated_at: '' },
    agreed: { terms: TERMS_VERSION },
  })
}
