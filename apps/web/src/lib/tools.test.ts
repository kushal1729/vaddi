import { expect, it } from 'vitest'
import { calculate } from './calculator'
import { sampleBook } from './sample-book'
import { runTool, tools } from './tools'

const book = sampleBook()
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each tool answers in its own shape
const run = (name: string, args?: object) => runTool(book, name, args).result as any

it.each([
  ['2 + 3 * 4', 14], ['(2 + 3) * 4', 20], ['-5 - -2', -3], ['₹2,00,000 / 7250', 27.59], ['1,25,000 × 2%', 2500], ['((1))', 1], ['10 / 4 / 5', 0.5],
])('calculates %s', (sum, value) => expect(calculate(sum)).toBe(value))

it.each(['', '2 +', '2 2', '(2', '2)', '2 2 +', 'alert(1)', 'process.exit()', '1 ** 2', '1 / 0', '('.repeat(400)])('refuses %s', (sum) => {
  expect(() => calculate(sum)).toThrow()
})

it('answers the break-even question', () => {
  // Owes 10,00,000 + 17,500 interest; has out 8,00,000 + 20,000 vaddi. Short by 1,97,500 and keeping 7,250 a month.
  const ahead = run('look_ahead', {})
  expect(ahead.today).toEqual({ lent_and_kept_minus_owed: '-₹1,97,500', vaddi_each_month: '₹16,000', bank_interest_each_month: '₹8,750', kept_each_month: '₹7,250' })
  expect(ahead).toMatchObject({ months_to_zero: 28, zero_by: '2028-07' })
  expect(ahead.vaddi_that_covers_bank_interest).toBe('₹1.10 per ₹100 a month (13.2% a year)')
  expect(ahead.amount_to_have_lent_at_todays_vaddi_to_cover_bank_interest).toBe('₹4,37,500')
  expect(run('look_ahead', { collected_percent: 50 }).months_to_zero).toBe('never at this rate')
})

it('tries changes without counting borrowed money twice', () => {
  const now = run('look_ahead', {}).today
  // Borrow 1,00,000 more at 12% and lend it at ₹2: the gap today is the same, and ₹1,000 more is kept each month.
  const after = run('look_ahead', { borrow_more: 1_00_000, borrow_more_rate: 12, lend_more: 1_00_000, lend_more_vaddi: 2 }).today
  expect(after.lent_and_kept_minus_owed).toBe(now.lent_and_kept_minus_owed)
  expect(after.kept_each_month).toBe('₹8,250')
  expect(run('look_ahead', { lend_more: 1000 }).error).toMatch(/lend_more_vaddi/)
})

it('finds who has not paid', () => {
  const late = run('find_loans', { side: 'lent', late_only: true })
  expect(late.loans.map((l: { name: string; late: string }) => [l.name, l.late])).toEqual([['Ravi', '₹12,000'], ['Lakshmi', '₹8,000']])
  expect(run('find_loans', { side: 'lent', name: 'rav' }).loans[0].payments).toEqual([{ date: '2026-02-15', interest: '₹12,000', principal: '₹0' }])
  expect(run('past_payments', { from: '2026-02-01', to: '2026-02-28' })).toMatchObject({ vaddi_received: '₹12,000', interest_kept: '₹12,000' })
})

it('works out interest and EMI with the engine', () => {
  expect(run('loan_interest', { principal: 1_00_000, vaddi: 2, months: 6 })).toMatchObject({ interest_each_month: '₹2,000', total_interest: '₹12,000' })
  expect(run('loan_interest', { principal: 1_00_000, yearly_percent: 12, months: 12, emi: true })).toMatchObject({ emi: '₹8,884.88' })
})

it('refuses bad requests with a reason instead of failing', () => {
  expect(runTool(book, 'delete_loan', {})).toEqual({ ok: false, result: { error: 'There is no tool called delete_loan' } })
  expect(run('find_loans').error).toBe('find_loans needs side')
  expect(run('find_loans', { side: 'both' }).error).toMatch(/must be one of/)
  expect(run('look_ahead', { months: 100000 }).error).toMatch(/from 1 to 600/)
  expect(run('look_ahead', { months: '12' }).error).toMatch(/must be a number/)
  expect(run('look_ahead', { constructor: 1 }).error).toMatch(/does not take/)
  expect(run('past_payments', { from: '2026-02-31' }).error).toMatch(/YYYY-MM-DD/)
  expect(run('calculate', { expression: 'fetch("x")' }).error).toMatch(/Write a sum/)
})

it('keeps every tool described for the AI', () => {
  for (const tool of tools) expect(tool.description.length, tool.name).toBeGreaterThan(30)
})
