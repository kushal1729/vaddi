import { LARGEST, loanStatus, vaddiToAnnualBps } from '@vaddi/engine'
import type { Person, Raw } from './book'
import type { Change } from './changes'
import { parseRupees } from './money'
import { tidyName } from './names'

/** Cells pasted from a spreadsheet, or a CSV file saved from one. */
export function readCells(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split('\n', 1)[0]!
  const mark = ['\t', ';', ','].find((c) => firstLine.includes(c)) ?? ','
  const rows: string[][] = [[]]
  // A cell in quotes may hold the mark, new lines, and quotes written twice.
  for (const [, quoted, plain, end] of clean.matchAll(new RegExp(`(?:"((?:[^"]|"")*)"|([^${mark}\\r\\n]*))(${mark}|\\r?\\n|$)`, 'g'))) {
    rows.at(-1)!.push((quoted?.replaceAll('""', '"') ?? plain ?? '').trim())
    if (end === '') break
    if (end !== mark) rows.push([])
  }
  return rows.filter((row) => row.some(Boolean))
}

const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** A day as people write it: 2026-12-31, 31/12/2026, 31-12-26 or 31 Dec 2026. Null when it is none of these. */
export function readDay(text: string, monthFirst: boolean): string | null {
  const whole = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text)
  const parts = whole ?? /^(\d{1,2})[-/. ]+(\d{1,2}|[a-z]{3,9})[-/., ]+(\d{4}|\d{2})$/i.exec(text)
  if (!parts) return null
  const [, a, b, c] = parts as unknown as [string, string, string, string]
  const named = monthNames.indexOf(b.slice(0, 3).toLowerCase()) + 1
  const [year, month, day] = whole ? [a, b, c] : named ? [c, String(named), a] : monthFirst ? [c, a, b] : [c, b, a]
  const date = `${year.padStart(4, '20')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : null
}

export const fields = ['name', 'phone', 'amount', 'vaddi', 'given', 'paidUpTo', 'note'] as const
export type Field = (typeof fields)[number]
export type Problem = 'bringNoName' | 'bringNoAmount' | 'bringNoVaddi' | 'bringNoDate' | 'bringBadUpTo'
export type Line = { name: string; phone: string; principal: number; bps: number; start: string; paid: number; paidOn: string | null; note: string }

/** One row as a loan, or what is wrong with it. */
export function readLine(cells: string[], columns: (Field | '')[], today: string, monthFirst: boolean): Line | Problem {
  const cell = (field: Field) => cells[columns.indexOf(field)] ?? ''
  const name = tidyName(cell('name')).slice(0, 100)
  if (!name) return 'bringNoName'
  const principal = parseRupees(cell('amount'))
  if (!principal) return 'bringNoAmount'
  const vaddi = parseRupees(cell('vaddi'))
  if (vaddi === null || vaddi > 8333) return 'bringNoVaddi'
  const start = readDay(cell('given'), monthFirst)
  if (!start || start > today || start < '1990-01-01') return 'bringNoDate'
  const paidOn = cell('paidUpTo') ? readDay(cell('paidUpTo'), monthFirst) : null
  if (cell('paidUpTo') && (!paidOn || paidOn < start || paidOn > today)) return 'bringBadUpTo'
  const bps = vaddiToAnnualBps(vaddi)
  // What was collected before the book began goes in as one payment, so that no old month looks unpaid.
  const paid = paidOn ? loanStatus({ principal, annualBps: bps, startDate: start, compounding: 'none' }, [], paidOn).interestDue : 0
  return { name, phone: cell('phone').slice(0, 20), principal, bps, start, paid, paidOn, note: cell('note').slice(0, 500) }
}

const digits = (phone: string | null) => (phone ?? '').replace(/\D/g, '').slice(-10)
/** The rows to save. Only the same name with the same phone number is the same person. */
export function linesToChanges(lines: Line[], people: Pick<Person, 'id' | 'name' | 'phone'>[]): Change[] {
  const keyOf = (name: string, phone: string | null) => (digits(phone) ? `${tidyName(name)} ${digits(phone)}` : crypto.randomUUID())
  const ids = new Map(people.map((p) => [keyOf(p.name, p.phone), p.id]))
  const borrowers: { id: string; name: string; phone: string | null }[] = []
  const loans = [], entries = []
  for (const line of lines) {
    const key = keyOf(line.name, line.phone)
    let borrower_id = ids.get(key)
    if (!borrower_id) {
      borrower_id = crypto.randomUUID()
      ids.set(key, borrower_id)
      borrowers.push({ id: borrower_id, name: line.name, phone: line.phone || null })
    }
    const loan_id = crypto.randomUUID()
    loans.push({ id: loan_id, borrower_id, principal_paise: line.principal, annual_bps: line.bps, start_date: line.start, notes: line.note || null })
    if (line.paid) entries.push({ id: crypto.randomUUID(), payment_id: crypto.randomUUID(), loan_id, kind: 'interest', amount_paise: line.paid, paid_on: line.paidOn! })
  }
  const changes: Change[] = [{ table: 'borrowers', rows: borrowers }, { table: 'loans', rows: loans }, { table: 'ledger_entries', rows: entries }]
  return changes.filter((change) => change.rows.length > 0)
}

type Backup = Omit<Raw, 'documents' | 'photos' | 'agreed' | 'lender'>
/** Checked before anything is saved, because the database would stop at the first bad row and leave half a book. */
const isSound = (row: unknown) => typeof row === 'object' && row !== null && Object.entries(row).every(([column, value]) =>
  value === null || (/_(on|until|date)$/.test(column) ? typeof value === 'string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value))
    : !column.endsWith('_paise') || (Number.isInteger(value) && value > 0 && value <= LARGEST)))
/** A file made by "Download everything", or null when it is something else. */
export function readBackup(text: string): Backup | null {
  try {
    const book = JSON.parse(text)
    const lists: (keyof Backup)[] = ['borrowers', 'loans', 'bankLoans', 'rates', 'links', 'entries', 'reversals', 'closings', 'followUps']
    return lists.every((list) => Array.isArray(book[list]) && book[list].length <= 60_000 && book[list].every(isSound)) ? book : null
  } catch {
    return null
  }
}

/** The whole book as new rows. Everything gets a new id, because the old ones may still be in use in another account. */
export function backupToChanges(book: Backup): Change[] {
  const ids = new Map<unknown, string>()
  const fresh = (id: unknown) => {
    if (id === null || id === undefined) return null
    if (!ids.has(id)) ids.set(id, crypto.randomUUID())
    return ids.get(id)!
  }
  const rows = <T extends object>(list: T[], leaveOut: string[] = []) => list.map((row) => Object.fromEntries(Object.entries(row)
    .filter(([column]) => !['owner_id', 'created_at', 'waiting', ...leaveOut].includes(column))
    .map(([column, value]) => [column, column === 'id' || column.endsWith('_id') ? fresh(value) : value])))
  const changes = [
    { table: 'borrowers', rows: rows(book.borrowers) },
    { table: 'bank_loans', rows: rows(book.bankLoans, ['deleted_at']) },
    { table: 'loans', rows: rows([...book.loans].sort((a, b) => a.number - b.number), ['number', 'deleted_at']) }, // numbered again, in the same order
    { table: 'rate_changes', rows: rows(book.rates) },
    { table: 'funding_links', rows: rows(book.links) },
    { table: 'ledger_entries', rows: rows(book.entries, ['corrects_id']) }, // what was corrected is among the reversals
    { table: 'ledger_reversals', rows: rows(book.reversals) },
    { table: 'closings', rows: rows(book.closings) },
    { table: 'follow_ups', rows: rows(book.followUps) },
  ] as Change[]
  // The database stops a request after 8 seconds. It checks every entry against its loan, which takes about 2 for a thousand.
  const most = 1000
  return changes.flatMap((change) => Array.from({ length: Math.ceil(change.rows.length / most) }, (_, i) => ({ ...change, rows: change.rows.slice(i * most, (i + 1) * most) }) as Change))
}
