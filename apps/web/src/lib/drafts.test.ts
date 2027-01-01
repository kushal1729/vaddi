import { expect, it } from 'vitest'
import { draftPayment } from './drafts'
import { withoutNames } from './hidden-names'
import { bankRow, lentRow, sampleRaw } from './sample-book'

const { book } = withoutNames(sampleRaw({
  loans: [lentRow('l1', 'Ravi'), lentRow('l2', 'Lakshmi', { number: 2 }), lentRow('l3', 'Ravi', { number: 3 })],
  bankLoans: [bankRow('gold')],
}), '2026-03-15')
const draft = (input: object, sentence: string) => draftPayment(book, input, sentence).draft

it('prepares a payment for the loan it fits', () => {
  expect(draft({ who: 'P2', amount: 5000 }, 'P2 paid 5,000 by UPI yesterday')).toEqual({ side: 'lent', loans: ['l2'], amount: 5000_00, date: '2026-03-14', mode: 'upi' })
  expect(draft({ who: 'B1', amount: 875 }, 'Paid B1 ₹875')).toEqual({ side: 'owe', loans: ['gold'], amount: 875_00, date: '2026-03-15' })
  expect(draft({ who: 'P1' }, 'P1 paid this month’s vaddi')).toEqual({ side: 'lent', loans: ['l1', 'l3'], towards: 'interest', date: '2026-03-15' })
})
it('reads the day, the purpose and the way from the words, not from the AI', () => {
  const read = (sentence: string, date?: string) => { const { date: on, towards, mode } = draft({ who: 'P2', ...(date && { date }) }, sentence)!; return [on, towards, mode] }
  expect(read('P2 gave 1,250 yesterday', '2026-03-15')).toEqual(['2026-03-14', undefined, undefined])
  expect(read('P2 paid the principal in cash the day before yesterday')).toEqual(['2026-03-13', 'principal', 'cash'])
  expect(read('P2 paid 5 days ago by cheque')).toEqual(['2026-03-10', undefined, 'cheque'])
  expect(read('P2 paid interest and principal on the 3rd, please check', '2026-03-03')).toEqual(['2026-03-03', 'both', undefined])
  expect(read('P2 నిన్న వడ్డీ 4500 ఫోన్‌పేలో కట్టాడు')).toEqual(['2026-03-14', 'interest', undefined])
  expect(read('P2 ఈరోజు అసలులో 10,000 నగదుగా ఇచ్చాడు')).toEqual(['2026-03-15', 'principal', 'cash'])
  expect(read('P2 ने कल 5 हज़ार ब्याज नकद दिए')).toEqual(['2026-03-14', 'interest', 'cash'])
  expect(read('P2 ने निकलते समय 500 दिए', '2026-03-01')).toEqual(['2026-03-01', undefined, undefined]) // कल is inside another word
})
it('never fills in an amount that was not said', () => {
  expect(draft({ who: 'P2', amount: 50000 }, 'P2 paid 5,000')).toMatchObject({ amount: 0 })
  expect(draft({ who: 'P2', amount: 5000 }, 'P2 5 వేలు ఇచ్చాడు')).toMatchObject({ amount: 5000_00 })
  expect(draft({ who: 'P2', amount: 5000, amount_words: 'ఐదు వేలు' }, 'P2 ఐదు వేలు ఇచ్చాడు')).toMatchObject({ amount: 5000_00 })
  expect(draft({ who: 'P2', amount: 5000, amount_words: 'five thousand' }, 'P2 paid me')).toMatchObject({ amount: 0 })
})
it('refuses a person, a day or a shape that cannot be', () => {
  expect(draftPayment(book, { who: 'P9', amount: 5000 }, 'P9 paid 5000')).toEqual({ result: { error: 'No running loan fits that name' } })
  expect(draftPayment(book, { amount: 5000 }, '5000').result).toEqual({ error: 'draft_payment needs who' })
  expect(draftPayment(book, { who: 'P1', loan_id: 'l2' }, '').result).toEqual({ error: 'draft_payment does not take loan_id' })
  for (const date of ['2026-12-31', 'yesterday', '1990-01-01']) expect(draft({ who: 'P1', date }, '')).toMatchObject({ date: '2026-03-15' })
})
