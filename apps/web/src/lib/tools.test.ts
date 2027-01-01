import { expect, it } from 'vitest'
import { buildBook } from './book'
import { calculate, numbersIn } from './calculator'
import { bankRow, entry, lentRow, person, rawBook, sampleBook, sampleRaw } from './sample-book'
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
  expect(ahead.vaddi_that_covers_bank_interest).toBe('₹1.10 a month per 100 (13.2% a year)')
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

it('counts neither a loan given up as lost nor a rate that has changed since', () => {
  type Ahead = { today: { vaddi_each_month: string } }
  const lost = buildBook(sampleRaw({ closings: [{ id: 'c', loan_id: 'l2', bank_loan_id: null, closed_on: '2026-03-01', reason: 'written_off', note: null, owner_id: 'me', created_at: '' }] }), '2026-03-15')
  expect((runTool(lost, 'look_ahead', {}).result as Ahead).today.vaddi_each_month).toBe('₹12,000') // Lakshmi's ₹4,000 will not come
  const raised = buildBook(sampleRaw({ rates: [{ id: 'r', loan_id: 'l1', bank_loan_id: null, annual_bps: 3600, changed_on: '2026-03-01', owner_id: 'me', created_at: '' }] }), '2026-03-15')
  expect((runTool(raised, 'look_ahead', {}).result as Ahead).today.vaddi_each_month).toBe('₹22,000')
})

it('finds who has not paid', () => {
  const late = run('find_loans', { side: 'lent', late_only: true })
  expect(late.loans.map((l: { who: string; loan: number; late: string }) => [l.who, l.loan, l.late])).toEqual([['Ravi', 1, '₹12,000'], ['Lakshmi', 2, '₹8,000']])
  expect(late).toMatchObject({ count: 2, late: '₹20,000' })
  expect(run('find_loans', { side: 'lent', who: 'rav' }).loans[0]).toMatchObject({ vaddi: '₹2 a month per 100 (24% a year)', latest_payments: [{ date: '2026-02-15', interest: '₹12,000', principal: '₹0' }] })
  expect(run('find_loans', { side: 'borrowed' }).loans[0]).toMatchObject({ who: 'Gold Bank', interest_each_month: '₹8,750' })
  expect(run('find_loans', { side: 'lent', who: 'Mohan' })).toMatchObject({ count: 0, note: expect.stringContaining('spelling') })
})
it('lists a few loans in the app and all of them for a review, and says so', () => {
  const many = buildBook(rawBook({ borrowers: [person('Ravi')], loans: Array.from({ length: 40 }, (_, i) => lentRow(`l${i}`, 'Ravi', { number: i + 1 })) }), '2026-03-15')
  const short = runTool(many, 'find_loans', { side: 'lent' }).result as { count: number; loans: object[]; note: string }
  expect([short.count, short.loans.length, short.note]).toEqual([40, 12, 'Only 12 are listed. The totals count all.'])
  const all = runTool(many, 'find_loans', { side: 'lent' }, 500).result as { loans: object[]; note?: string }
  expect([all.loans.length, all.note]).toEqual([40, undefined])
  expect(all.loans[0]).toHaveProperty('principal_at_first')
})

it('says how someone has paid, as facts', () => {
  const book = buildBook(sampleRaw({
    entries: [entry('e1', { loan_id: 'l1' }, 'interest', 12_000_00, '2026-02-15'), entry('e2', { loan_id: 'l1' }, 'interest', 12_000_00, '2026-03-25')],
    followUps: [{ id: 'f', loan_id: 'l2', kind: 'promise', promised_on: '2026-04-20', note: 'his brother will bring it', owner_id: 'me', created_at: '' }],
  }), '2026-04-16')
  const [ravi] = runTool(book, 'repayment_record', { who: 'ravi' }).result as Record<string, unknown>[]
  expect(ravi).toMatchObject({ who: 'Ravi', loan: 1, months_due: 3, paid_on_time: 1, paid_late: ['2026-03: 10 days'], not_paid: ['2026-04: 1 days'], vaddi_paid: '₹24,000', last_payment: { date: '2026-03-25' } })
  const lakshmi = runTool(book, 'repayment_record', { who: 'Lakshmi' })
  expect(lakshmi.result).toMatchObject([{ promised_to_pay_on: '2026-04-20', unpaid_months: 3 }])
  expect(JSON.stringify(lakshmi)).not.toMatch(/brother|score/)
})

it('says what falls due, and what is late already', () => {
  // On 15 March Ravi's second month is due today. Lakshmi and the bank have been waiting since February, and today's month joins that.
  expect(run('due_between', { to: '2026-04-30' })).toMatchObject({ to_collect: '₹28,000', to_pay_banks: '₹8,750', late_from_people: '₹8,000', late_to_banks: '₹17,500' })
  const april = run('due_between', { from: '2026-04-01', to: '2026-04-30', side: 'lent' })
  expect(april).toMatchObject({ to_collect: '₹16,000', items: [{ date: '2026-04-15', who: 'Ravi', loan: 1, what: 'vaddi', amount: '₹12,000' }, { who: 'Lakshmi', amount: '₹4,000' }] })
  expect(april).not.toHaveProperty('late_from_people')
  expect(run('due_between', { to: '2026-01-31' }).error).toMatch(/past_payments/)
  expect(run('due_between', { to: '2036-01-31' }).error).toMatch(/24 months/)
})

it('works out what closes a loan, by the lender’s rule for a broken month', () => {
  expect(run('amount_to_close', { side: 'lent', who: 'Lakshmi', on: '2026-03-25' })).toMatchObject([{ principal: '₹2,00,000', interest: '₹9,333.33', total: '₹2,09,333.33' }])
  const full = buildBook(sampleRaw({ lender: { owner_id: 'me', country: 'IN', time_zone: 'Asia/Kolkata', broken_month: 'full', business: null, phone: null, address: null, licence_no: null, licence_until: null, most_vaddi: null, updated_at: '' } }), '2026-03-15')
  expect(runTool(full, 'amount_to_close', { side: 'lent', who: 'Lakshmi', on: '2026-03-25' }).result).toMatchObject([{ interest: '₹12,000' }])
})

it('adds up a period as the reports do', () => {
  expect(run('past_payments', { from: '2026-02-01', to: '2026-02-28' })).toMatchObject({ vaddi_received: '₹12,000', interest_kept: '₹12,000', newly_lent: '₹0' })
  expect(run('past_payments', { from: '2026-01-01' })).toMatchObject({ to: '2026-03-15', newly_lent: '₹8,00,000', newly_borrowed: '₹10,00,000' })
  expect(run('past_payments', { from: '2026-01-01', who: 'Lakshmi' })).toMatchObject({ vaddi_received: '₹0', newly_lent: '₹2,00,000', newly_borrowed: '₹0' })
})

it('speaks of the lender’s own money', () => {
  const abroad = buildBook(sampleRaw({ lender: { owner_id: 'me', country: 'GB', time_zone: 'Europe/London', broken_month: 'days', business: null, phone: null, address: null, licence_no: null, licence_until: null, most_vaddi: null, updated_at: '' }, bankLoans: [bankRow('gold')] }), '2026-03-15')
  expect(runTool(abroad, 'loan_interest', { principal: 100000, vaddi: 2 }).result).toMatchObject({ interest_each_month: '£2,000' })
  expect(runTool(abroad, 'calculate', { expression: '100000 * 2' }).result).toEqual({ result: '200,000' })
  expect(run('calculate', { expression: '100000 * 2' })).toEqual({ result: '2,00,000' }) // and back, for the next person's request
  expect(JSON.stringify(tools)).not.toMatch(/India|rupee|₹/)
})

it.each([
  ['₹1,00,000', 100000], ['1.5 lakh', 150000], ['5k', 5000], ['5 వేలు', 5000], ['౨౦౦౦', 2000], ['2 लाख', 200000], ['१० हज़ार', 10000], ['1.2 crore', 12000000], ['£1,234.50', 1234.5], ['3 kg', 3],
])('reads %s', (text, value) => expect(numbersIn(text).map((n) => n.value)).toEqual([value]))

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
  expect(run('due_between', { to: 'tomorrow' }).error).toMatch(/YYYY-MM-DD/)
  expect(run('repayment_record').error).toBe('repayment_record needs who')
  expect(run('calculate', { expression: 'fetch("x")' }).error).toMatch(/Write a sum/)
})

it('keeps every tool described for the AI', () => {
  for (const tool of tools) expect(tool.description.length, tool.name).toBeGreaterThan(30)
})
