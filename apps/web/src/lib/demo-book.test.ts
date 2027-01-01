import { afterEach, expect, test, vi } from 'vitest'
import { buildBook } from './book'
import { demoRaw } from './demo-book'
import { setPlace, today } from './place'

afterEach(() => { vi.useRealTimers(); setPlace(null) })

test.each([['IN', '2026-12-30'], ['US', '2027-02-28'], ['JP', '2028-02-29'], ['IN', '2027-03-31']])('the sample book makes sense in %s on %s', (country, date) => {
  vi.useFakeTimers({ now: new Date(`${date}T12:00:00Z`) })
  const raw = demoRaw({ country, time_zone: 'UTC' })
  const book = buildBook(raw, today())
  expect(book.today).toBe(date)
  // It shows what the app is for: money both ways, a profit, somebody late, and two people who share a name.
  expect(book.totals.comesIn).toBeGreaterThan(book.totals.charged)
  expect(book.items.filter((item) => item.side === 'lent' && item.date < date).length).toBeGreaterThanOrEqual(2)
  expect(book.items.some((item) => item.side === 'owe' && item.date < date)).toBe(false)
  expect(book.people.filter((p) => p.name === 'Ravi Kumar')).toHaveLength(2)
  const scores = book.people.flatMap((p) => p.score.score ?? [])
  expect(Math.max(...scores) - Math.min(...scores)).toBeGreaterThan(20) // good payers and late ones
  // Nothing in it could not have been saved in a real book.
  for (const entry of raw.entries) expect(entry.paid_on <= date && Number.isInteger(entry.amount_paise) && entry.amount_paise > 0).toBe(true)
  expect(new Set(raw.loans.map((l) => l.number)).size).toBe(raw.loans.length)
  for (const loan of [...raw.loans, ...raw.bankLoans]) expect(loan.start_date <= date && Number.isInteger(loan.annual_bps)).toBe(true)
  for (const bank of book.bank) expect(bank.free).toBeGreaterThanOrEqual(0)
})
