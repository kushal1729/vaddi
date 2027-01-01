import { expect, it } from 'vitest'
import { buildBook, type Raw } from './book'
import { remindersOf } from './reminders'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'

const book = (parts: Partial<Raw>, today = '2026-01-20') => buildBook(rawBook({ borrowers: [person('ravi'), person('lakshmi')], ...parts }), today)

it('speaks at 9 on the day something is due and on the day before, with amounts and no names', () => {
  // Two loans of ₹2,000 a month due on the 15th, and ₹875 to the bank on the 10th.
  const reminders = remindersOf(book({ loans: [lentRow('l1', 'ravi'), lentRow('l2', 'lakshmi')], bankLoans: [bankRow('gold')] }), 'en')
  expect(reminders).toEqual([
    { on: '2026-02-09', title: 'Due tomorrow', body: '1 to pay, ₹875.', url: '/owe' },
    { on: '2026-02-10', title: 'Due today', body: '1 to pay, ₹875.', url: '/owe' },
    { on: '2026-02-14', title: 'Due tomorrow', body: '2 to collect, ₹4,000.', url: '/collect' },
    { on: '2026-02-15', title: 'Due today', body: '2 to collect, ₹4,000.', url: '/collect' },
    { on: '2026-03-09', title: 'Due tomorrow', body: '1 to pay, ₹875.', url: '/owe' },
    { on: '2026-03-10', title: 'Due today', body: '1 to pay, ₹875.', url: '/owe' },
    { on: '2026-03-14', title: 'Due tomorrow', body: '2 to collect, ₹4,000.', url: '/collect' },
    { on: '2026-03-15', title: 'Due today', body: '2 to collect, ₹4,000.', url: '/collect' },
  ])
  expect(JSON.stringify(reminders)).not.toMatch(/ravi|lakshmi/i)
})

it('says both when one is due today and another tomorrow, in the language of the app', () => {
  const both = book({ loans: [lentRow('l1', 'ravi'), lentRow('l2', 'lakshmi', { start_date: '2026-01-16' })] })
  expect(remindersOf(both, 'en').find(({ on }) => on === '2026-02-15')).toMatchObject({ title: 'Due today', body: '1 to collect, ₹2,000. Tomorrow: 1 to collect, ₹2,000.' })
  expect(remindersOf(both, 'te').find(({ on }) => on === '2026-02-15')!.body).toContain('రేపు')
})

it('is silent about what is paid, and about a book with nothing in it', () => {
  const paid = book({ loans: [lentRow('l1', 'ravi')], entries: [entry('e1', { loan_id: 'l1' }, 'interest', 2_000_00, '2026-01-20')] })
  expect(remindersOf(paid, 'en').map(({ on }) => on)).toEqual(['2026-03-14', '2026-03-15'])
  expect(remindersOf(book({}), 'en')).toEqual([])
})
