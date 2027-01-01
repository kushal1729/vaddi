import { afterEach, expect, it } from 'vitest'
import { ageing, alertDay, alertsOf, listsOf, owedNow, toCollect, urgency, type Collect } from './alerts'
import { buildBook, type Raw } from './book'
import { setPlace } from './place'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'

afterEach(() => setPlace(null))
const contact = (id: string, loan_id: string, kind: string, on: string, promised_on: string | null = null): Raw['followUps'][number] =>
  ({ id, loan_id, kind, promised_on, note: null, owner_id: 'me', created_at: `${on}T06:00:00Z` })
const row = (more: Partial<Collect>): Omit<Collect, 'loan'> => ({ late: [{ what: 'vaddi', date: '2026-01-01', amount: 1 }], soon: [], amount: 100, days: 10, broken: 0, contact: { kind: 'call', days: 0 }, ...more })

// Three loans of ₹1,00,000 at ₹2 vaddi, due on the 15th, the 20th and the 24th.
const raw = (): Raw => rawBook({
  borrowers: [person('a', { name: 'ravi' }), person('b', { name: 'ravi' }), person('c', { name: 'lakshmi' })],
  loans: [lentRow('l1', 'a', { number: 1 }), lentRow('l2', 'b', { number: 2, start_date: '2026-01-20' }), lentRow('l3', 'c', { number: 3, start_date: '2026-01-24' })],
})
const collect = (r: Raw, today: string) => toCollect(buildBook(r, today))

it('ranks by lateness, then amount, broken promises and how long nobody has been in touch', () => {
  const points = (more: Partial<Collect>) => urgency(row(more), 1000, '2026-03-01')
  expect(points({ days: 45 })).toBeGreaterThan(points({ days: 10 }))
  expect(points({ days: 400 })).toBe(points({ days: 90 }))
  expect(points({ amount: 1000 })).toBeGreaterThan(points({ amount: 100 }))
  expect(points({ broken: 1 })).toBeGreaterThan(points({ broken: 0 }))
  expect(points({ contact: { kind: 'call', days: 14 } })).toBeGreaterThan(points({ contact: { kind: 'call', days: 1 } }))
  expect(points({ contact: undefined })).toBe(points({ contact: { kind: 'call', days: 14 } }))
  // The day somebody named has not come yet, so everyone else who is late goes first. Whoever is not late comes last.
  const waits = points({ days: 90, amount: 1000, broken: 2, contact: undefined, promise: { id: 'p', on: '2026-03-02', state: 'open' } })
  expect(waits).toBeLessThan(points({ days: 1, amount: 1 }))
  expect(points({ promise: { id: 'p', on: '2026-03-01', state: 'open' } })).toBe(points({}))
  expect(points({ late: [], days: 0 })).toBeLessThan(waits)
  expect(points({ late: [], days: -1 })).toBeGreaterThan(points({ late: [], days: -5 }))
})

it('lists each loan by itself: who is late, and who must pay within a week', () => {
  const rows = collect(raw(), '2026-02-20')
  expect(rows.map((r) => [r.loan.borrower.name, r.loan.number, r.days, r.amount])).toEqual([['Ravi', 1, 5, 2_000_00], ['Ravi', 2, 0, 2_000_00], ['Lakshmi', 3, -4, 2_000_00]])
  expect(rows.map((r) => [r.late.length, r.soon.length])).toEqual([[1, 0], [0, 1], [0, 1]])
  expect(collect(raw(), '2026-02-07')).toEqual([]) // eight days before the first is due
})

it('sorts what is late by how long each month of it has waited', () => {
  const r = raw()
  r.loans = [lentRow('l1', 'a', { ends_on: '2026-05-01' })] // ₹2,000 due on the 15th of each month from February
  const ages = (today: string, entries: Raw['entries'] = []) => { r.entries = entries; return ageing(collect(r, today), today) }
  expect(ages('2026-02-15')).toEqual([0, 0, 0, 0]) // due today is not late
  expect(ages('2026-03-17')).toEqual([4_000_00, 0, 0, 0]) // 30 days
  expect(ages('2026-03-18')).toEqual([2_000_00, 2_000_00, 0, 0])
  expect(ages('2026-05-10')).toEqual([1_00_000_00 + 2_000_00, 2_000_00, 2_000_00, 0]) // the principal has been late for nine days
  // Money covers the oldest month first, so half of February is left.
  expect(ages('2026-05-20', [entry('e1', { loan_id: 'l1' }, 'interest', 1_000_00, '2026-05-01')])).toEqual([1_00_000_00 + 2_000_00, 2_000_00, 2_000_00, 1_000_00])
  const rows = collect(r, '2029-06-01') // more months than the history looks back on
  expect(ageing(rows, '2029-06-01').reduce((a, b) => a + b)).toBe(listsOf(rows, '2029-06-01').late.amount)
})

it('asks for the principal as well once its day comes near', () => {
  const r = raw()
  r.loans = [lentRow('l1', 'a', { ends_on: '2026-03-20' })]
  const at = (today: string) => owedNow(buildBook(r, today).lent[0]!, today)
  expect(at('2026-03-13').soon).toEqual([{ what: 'vaddi', date: '2026-03-15', amount: 2_000_00 }, { what: 'principal', date: '2026-03-20', amount: 1_00_000_00 }])
  expect(at('2026-03-13').late).toEqual([{ what: 'vaddi', date: '2026-02-15', amount: 2_000_00 }])
  expect(at('2026-03-21').late.map((due) => due.what)).toEqual(['vaddi', 'principal'])
})

it('knows a promise that was kept from one that was not', () => {
  const promise = (entries: Raw['entries'], today: string, on = '2026-02-22') => {
    const r = raw()
    r.followUps = [contact('p1', 'l1', 'promise', '2026-02-18', on)]
    r.entries = entries
    const { promise, broken, contact: last } = collect(r, today).find((row) => row.loan.id === 'l1')!
    return { state: promise?.state, broken, last }
  }
  const part = (on: string) => [entry('e1', { loan_id: 'l1' }, 'interest', 500_00, on)]
  expect(promise([], '2026-02-22')).toEqual({ state: 'open', broken: 0, last: { kind: 'promise', days: 4 } })
  expect(promise([], '2026-02-23')).toMatchObject({ state: 'broken', broken: 1 })
  expect(promise(part('2026-02-22'), '2026-02-23')).toMatchObject({ state: undefined, broken: 0 })
  expect(promise(part('2026-02-24'), '2026-02-25')).toMatchObject({ state: undefined, broken: 1 }) // it came, but late
  expect(promise(part('2026-02-18'), '2026-02-23')).toMatchObject({ state: 'broken' }) // part paid, and the rest promised
  expect(promise(part('2026-02-18'), '2026-02-23', '2026-02-18')).toMatchObject({ state: undefined, broken: 0 }) // promised for the same day
})

it('reads the newest contact, also one that was added on this device a moment ago', () => {
  const r = raw()
  r.followUps = [contact('f2', 'l1', 'visit', '2026-02-18'), contact('f1', 'l1', 'reminder', '2026-02-16'), contact('f3', 'l1', 'call', '2026-02-19')]
  expect(collect(r, '2026-02-20')[0]!.contact).toEqual({ kind: 'call', days: 1 })
  // Half past six in the evening in London is already the next day in Kolkata.
  r.followUps = [{ ...contact('f1', 'l1', 'call', '2026-02-19'), created_at: '2026-02-19T18:40:00Z' }]
  expect(collect(r, '2026-02-20')[0]!.contact!.days).toBe(0)
  setPlace({ country: 'GB', time_zone: 'Europe/London' })
  expect(collect(r, '2026-02-20')[0]!.contact!.days).toBe(1)
})

it('adds up each list', () => {
  const r = raw()
  r.followUps = [contact('p1', 'l1', 'promise', '2026-03-16', '2026-03-25')]
  const lists = listsOf(collect(r, '2026-03-18'), '2026-03-18')
  const shown = Object.fromEntries(Object.entries(lists).map(([name, { rows, amount }]) => [name, [rows.map((row) => row.loan.number), amount]]))
  expect(shown).toEqual({
    all: [[2, 3, 1], 12_000_00], // loan 1 is the latest, but it named a day
    late: [[2, 3, 1], 8_000_00],
    week: [[2, 3], 4_000_00],
    promised: [[1], 4_000_00],
  })
})

it('alerts on both sides of the book, and on papers that run out', () => {
  const r = raw()
  r.loans = [lentRow('l1', 'a', { ends_on: '2026-04-20', note_until: '2026-06-18' }), lentRow('l2', 'b', { number: 2, start_date: '2026-01-20' })]
  r.bankLoans = [
    bankRow('gold', { start_date: '2026-02-22', first_due_on: '2026-03-23', ends_on: '2026-05-19' }),
    bankRow('home', { repayment: 'emi', emi_paise: 8_814_86, emi_months: 12, start_date: '2026-02-24', first_due_on: '2026-03-24' }),
  ]
  r.followUps = [contact('p1', 'l1', 'promise', '2026-03-10', '2026-03-12')]
  r.lender = { owner_id: 'me', country: 'IN', time_zone: 'Asia/Kolkata', broken_month: 'days', business: null, phone: null, address: null, licence_no: null, licence_until: '2026-05-19', most_vaddi: null, updated_at: '' }
  const at = (today: string) => alertsOf(buildBook(r, today)).map((alert) => [alert.what, alert.id, alert.date])
  expect(at('2026-03-20')).toEqual([
    ['whatVaddi', 'l1', '2026-02-15'],
    ['whatVaddi', 'l2', '2026-02-20'],
    ['promise', 'l1', '2026-03-12'],
    ['whatInterest', 'gold', '2026-03-23'], // the EMI on the 24th is still four days off
    ['whatPrincipalBack', 'l1', '2026-04-20'],
    ['whatPrincipal', 'gold', '2026-05-19'],
    ['licence', undefined, '2026-05-19'],
    ['note', 'l1', '2026-06-18'],
  ])
  expect(at('2026-03-19').filter(([what]) => ['whatPrincipal', 'licence', 'note'].includes(what!))).toEqual([]) // one day too early for each
  r.closings = [{ id: 'c1', owner_id: 'me', loan_id: 'l1', bank_loan_id: null, reason: 'settled', closed_on: '2026-03-20', note: null, created_at: '' }]
  expect(at('2026-03-20').some(([, id]) => id === 'l1')).toBe(false)
})

it('is new again when a matter becomes more pressing or another month is unpaid, and not when part of it is paid', () => {
  const r = raw()
  r.loans = [lentRow('l1', 'a')]
  r.bankLoans = [bankRow('gold', { start_date: '2026-02-12', first_due_on: '2026-03-12' })]
  const keys = (today: string) => alertsOf(buildBook(r, today)).filter((alert) => alert.id === 'l1').map((alert) => alert.key)
  const [today] = keys('2026-02-15'), [next] = keys('2026-02-16'), [later] = keys('2026-03-14'), [month] = keys('2026-03-15')
  expect(new Set([today, next, month]).size).toBe(3)
  expect(later).toBe(next)
  r.entries = [entry('e1', { loan_id: 'l1' }, 'interest', 2_500_00, '2026-03-16')]
  expect(keys('2026-03-16')).toEqual([month])
  const bank = (today: string) => alertsOf(buildBook(r, today)).find((alert) => alert.id === 'gold')?.key
  expect(new Set(['2026-03-09', '2026-03-10', '2026-03-12', '2026-03-13', '2026-03-14'].map(bank)).size).toBe(3) // coming, today, late
  expect(bank('2026-03-08')).toBeUndefined()
})

it('alerts once a day, from 8 in the morning until 9 at night by the lender’s own clock', () => {
  const at = (zone: string, time: string, ...alerted: string[]) => alertDay(zone, alerted, Date.parse(time))
  expect([at('Asia/Kolkata', '2026-03-10T02:29:59Z'), at('Asia/Kolkata', '2026-03-10T02:30:00Z')]).toEqual([null, '2026-03-10'])
  expect([at('Asia/Kolkata', '2026-03-10T15:29:59Z'), at('Asia/Kolkata', '2026-03-10T15:30:00Z')]).toEqual(['2026-03-10', null])
  expect(at('Asia/Kolkata', '2026-03-10T09:00:00Z', '2026-03-09')).toBe('2026-03-10')
  expect(at('Asia/Kolkata', '2026-03-10T09:00:00Z', '2026-03-09', '2026-03-10')).toBeNull()
  // New York is an hour earlier by the world's clock once summer time begins on 8 March.
  expect([at('America/New_York', '2026-03-06T12:30:00Z'), at('America/New_York', '2026-03-10T12:30:00Z')]).toEqual([null, '2026-03-10'])
  // Half past eleven at night in the world's time: still the evening of the 9th in Newfoundland, and already the 10th in Auckland.
  expect([at('America/St_Johns', '2026-03-09T23:29:00Z'), at('America/St_Johns', '2026-03-09T23:30:00Z')]).toEqual(['2026-03-09', null])
  expect(at('Pacific/Auckland', '2026-03-09T23:30:00Z')).toBe('2026-03-10')
  expect(at('Pacific/Auckland', '2026-03-09T23:30:00Z', '2026-03-09')).toBe('2026-03-10')
  expect(at('America/New_York', '2026-03-10T00:30:00Z')).toBe('2026-03-09')
})
