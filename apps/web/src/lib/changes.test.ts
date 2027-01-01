import { expect, it } from 'vitest'
import { Say } from '@/i18n/say'
import { buildBook } from './book'
import { explain, withWaiting, type Change } from './changes'
import { entry, sampleRaw } from './sample-book'

const today = '2026-03-15'
const paid = (id: string, amount: number, more: object) => ({ id, payment_id: id, loan_id: 'l1', kind: 'interest', amount_paise: amount, paid_on: '2026-02-15', ...more })

it('puts a corrected payment in the place of the old one, whether or not the server has it yet', () => {
  const change: Change = { table: 'ledger_entries', rows: [paid('n1', 1_000_00, { payment_id: 'new', corrects_id: 'e1' }), paid('n2', 5_000_00, { payment_id: 'new', corrects_id: 'e1', kind: 'principal' })] }
  for (const confirmed of [true, false]) {
    const raw = withWaiting(sampleRaw(), [change], 'me', confirmed)
    expect(raw.reversals).toEqual([{ entry_id: 'e1', reason: 'corrected' }])
    const [ravi] = buildBook(raw, today).lent
    expect(ravi!.lines.map((line) => [line.id, line.interest, line.principal, line.reversed])).toEqual([['e1', 12_000_00, 0, 'corrected'], ['new', 1_000_00, 5_000_00, undefined]])
    expect(ravi!.status.interestCollected).toBe(1_000_00)
    expect(withWaiting(raw, [change], 'me').reversals).toHaveLength(1) // the same change again, as when its answer got lost
  }
})

it('takes out both halves of a payment that held interest and principal', () => {
  const entries = [entry('a', { loan_id: 'l1' }, 'interest', 100, '2026-02-15', { payment_id: 'p' }), entry('b', { loan_id: 'l1' }, 'principal', 900, '2026-02-15', { payment_id: 'p' })]
  const raw = withWaiting(sampleRaw({ entries }), [{ table: 'ledger_entries', rows: [paid('n', 700, { corrects_id: 'p' })] }], 'me')
  expect(raw.reversals.map((r) => r.entry_id)).toEqual(['a', 'b'])
})

it('says what the database refused in words the person can act on', () => {
  const key = (message: string) => { const why = explain(message); return why instanceof Say ? why.key : undefined }
  expect(['loan is closed', 'loan is deleted', 'entry was already changed', 'something on it is older than the start', 'more than that is linked to it', 'start date is out of range', 'else'].map(key))
    .toEqual(['loanClosed', 'loanDeleted', 'entryChanged', 'startTooLate', 'linkedMore', 'dateWrong', undefined])
})
