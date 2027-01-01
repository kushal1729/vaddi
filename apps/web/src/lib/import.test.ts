import { describe, expect, it, test } from 'vitest'
import { demoRaw } from './demo-book'
import { buildBook } from './book'
import { withWaiting } from './changes'
import { backupToChanges, linesToChanges, readBackup, readCells, readDay, readLine, type Field, type Line } from './import'
import { toCsv } from './csv'
import { today } from './place'
import { rawBook } from './sample-book'

const columns: Field[] = ['name', 'phone', 'amount', 'vaddi', 'given', 'paidUpTo', 'note']
const read = (...cells: string[]) => readLine(cells, columns, '2026-12-30', false)

describe('cells', () => {
  it('reads pasted cells, and CSV with commas, quotes and new lines inside cells', () => {
    expect(readCells('Ravi\t98765\t1,00,000\nLakshmi\t\t50000\n')).toEqual([['Ravi', '98765', '1,00,000'], ['Lakshmi', '', '50000']])
    expect(readCells('\uFEFFname,amount\r\n"Rao, Ravi","1,00,000"\r\n"said ""ok""","two\nlines"\r\n')).toEqual([['name', 'amount'], ['Rao, Ravi', '1,00,000'], ['said "ok"', 'two\nlines']])
    expect(readCells('a;1,5\nb;2')).toEqual([['a', '1,5'], ['b', '2']])
    expect(readCells('')).toEqual([])
    const rows = [['=1+1', 'a"b', 'రవి, కుమార్'], ['', '2', '']]
    expect(readCells(toCsv(rows))).toEqual([["'=1+1", 'a"b', 'రవి, కుమార్'], ['', '2', '']])
  })
  it('reads the ways people write a day', () => {
    for (const text of ['2026-12-31', '31/12/2026', '31-12-26', '31.12.2026', '31 Dec 2026', '31-Dec-26', '31 december, 2026']) expect(readDay(text, false), text).toBe('2026-12-31')
    expect(readDay('12/31/2026', true)).toBe('2026-12-31')
    for (const text of ['31/02/2026', '12/31/2026', '2026', 'soon', '', '46022']) expect(readDay(text, false), text).toBeNull()
  })
})

test('a row becomes a loan, with what was already collected as one payment', () => {
  expect(read('  RAVI   Kumar ', '98765 43210', '1,00,000', '2', '15/01/2026', '15/11/2026', 'shop')).toEqual({ name: 'ravi kumar', phone: '98765 43210', principal: 1_00_000_00, bps: 2400, start: '2026-01-15', paid: 20_000_00, paidOn: '2026-11-15', note: 'shop' })
  expect(read('', '', '1', '2', '15/01/2026')).toBe('bringNoName')
  expect(read('a', '', 'lots', '2', '15/01/2026')).toBe('bringNoAmount')
  expect(read('a', '', '1', '', '15/01/2026')).toBe('bringNoVaddi')
  expect(read('a', '', '1', '2', '15/01/2027')).toBe('bringNoDate')
  expect(read('a', '', '1', '2', '15/01/2026', '14/01/2026')).toBe('bringBadUpTo')
})

test('only the same name with the same phone is one person', () => {
  const line = (name: string, phone: string) => ({ name, phone, principal: 100, bps: 2400, start: '2026-01-01', paid: 0, paidOn: null, note: '' }) satisfies Line
  const changes = linesToChanges([line('ravi', '98765 43210'), line('ravi', '+91 9876543210'), line('ravi', ''), line('ravi', ''), line('lakshmi', '11111 11111')], [{ id: 'known', name: 'Lakshmi', phone: '1111111111' }])
  expect(changes.map((c) => [c.table, c.rows.length])).toEqual([['borrowers', 3], ['loans', 5]])
  expect(changes[1]!.rows.at(-1)).toMatchObject({ borrower_id: 'known' })
})

test('a downloaded book comes back the same in an empty one', () => {
  const raw = demoRaw({ country: 'IN', time_zone: 'Asia/Kolkata' })
  const changes = backupToChanges(readBackup(JSON.stringify({ name: 'x', ...raw }))!)
  const back = buildBook(withWaiting(rawBook(), changes, 'new', true), today())
  const before = buildBook(raw, today())
  expect(back.totals).toEqual(before.totals)
  expect(back.progress).toEqual(before.progress)
  expect(back.items.map((item) => [item.name, item.date, item.amount])).toEqual(before.items.map((item) => [item.name, item.date, item.amount]))
  expect(back.people.map((p) => [p.name, p.score.score])).toEqual(before.people.map((p) => [p.name, p.score.score]))
  expect(JSON.stringify(changes)).not.toContain('"me"')
  for (const other of ['', '{}', '[]', 'null', 'a,b']) expect(readBackup(other)).toBeNull()
  // One row the database would refuse stops the whole file, so half a book is never saved.
  for (const bad of [{ ends_on: '20266-01-01' }, { ends_on: '2026-02-31x' }, { start_date: 20260101 }, { principal_paise: 0.5 }, { principal_paise: 1e14 }, { principal_paise: '5' }]) {
    expect(readBackup(JSON.stringify({ ...raw, loans: [...raw.loans, { ...raw.loans[0], ...bad }] })), JSON.stringify(bad)).toBeNull()
  }
})
