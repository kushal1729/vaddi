import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, expect, it } from 'vitest'

const B = '00000000-0000-4000-8000-00000000000b'
const L = '00000000-0000-4000-8000-000000000001'
const K = '00000000-0000-4000-8000-000000000002'
const E1 = '00000000-0000-4000-8000-000000000003'
let db: PGlite
const proof = (mime = 'image/jpeg', content = `'\\xffd8'`) =>
  `insert into documents (loan_id, kind, file_name, mime_type, content) values ('${L}', 'promissory_note', 'note.jpg', '${mime}', ${content})`

async function as(user: string, sql: string) {
  await db.exec(`reset role; select set_config('test.uid', '${user}', false); set role authenticated;`)
  return db.query<any>(sql)
}

beforeAll(async () => {
  db = new PGlite()
  // Stand-in for what Amplify provides; the real stack is checked in phase 2.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth."user" (id text primary key);
    create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
    grant usage on schema auth to anon, authenticated;`)
  for (const f of readdirSync('apps/web/migrations').sort()) await db.exec(readFileSync(`apps/web/migrations/${f}`, 'utf8'))
})

beforeEach(async () => {
  await db.exec(`reset role; truncate auth."user" cascade; insert into auth."user" values ('asha'), ('ravi')`)
  await as('asha', `insert into borrowers (id, name) values ('${B}', 'Test Borrower')`)
  await as('asha', `insert into loans (id, borrower_id, principal_paise, annual_bps, start_date) values ('${L}', '${B}', 1000, 2400, '2026-01-15')`)
  await as('asha', `insert into bank_loans (id, bank_name, principal_paise, annual_bps, start_date, kind, repayment, first_due_on) values ('${K}', 'Test Bank', 600, 1050, '2026-01-01', 'gold', 'interest', '2026-02-01')`)
  await as('asha', `insert into ledger_entries (id, loan_id, kind, amount_paise, paid_on) values ('${E1}', '${L}', 'interest', 20, '2026-02-15')`)
})

it('hides every table from other owners', async () => {
  await as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 100)`)
  await as('asha', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'typo')`)
  await as('asha', proof())
  await as('asha', `insert into bank_rate_changes (bank_loan_id, annual_bps, changed_on) values ('${K}', 1000, '2026-03-01')`)
  for (const t of ['borrowers', 'loans', 'bank_loans', 'funding_links', 'ledger_entries', 'ledger_reversals', 'documents', 'bank_rate_changes']) {
    expect((await as('asha', `select * from ${t}`)).rows, t).toHaveLength(1)
    expect((await as('ravi', `select * from ${t}`)).rows, t).toHaveLength(0)
  }
  expect((await as('ravi', 'select * from active_ledger_entries')).rows).toHaveLength(0)
})

it('gives signed-out visitors nothing', async () => {
  await db.exec('reset role; set role anon')
  await expect(db.query('select * from borrowers')).rejects.toThrow(/permission denied/)
})

it('refuses writes for, or pointing at, another owner', async () => {
  await expect(as('ravi', `insert into borrowers (owner_id, name) values ('asha', 'x')`)).rejects.toThrow(/row-level security/)
  await expect(as('ravi', `insert into loans (borrower_id, principal_paise, annual_bps, start_date) values ('${B}', 1, 1, '2026-01-01')`)).rejects.toThrow(/foreign key/)
  await expect(as('ravi', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'interest', 1, '2026-01-01')`)).rejects.toThrow(/foreign key/)
  await expect(as('ravi', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'x')`)).rejects.toThrow(/foreign key/)
})

it('keeps the ledger append-only and loan terms fixed', async () => {
  await expect(as('asha', 'update ledger_entries set amount_paise = 1')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from ledger_entries')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from ledger_reversals')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'update loans set principal_paise = 1')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from loans')).rejects.toThrow(/foreign key/)
})

it('rejects a retried payment and drops a reversed one', async () => {
  await expect(as('asha', `insert into ledger_entries (id, loan_id, kind, amount_paise, paid_on) values ('${E1}', '${L}', 'interest', 20, '2026-02-15')`)).rejects.toThrow(/duplicate key/)
  expect((await as('asha', 'select * from active_ledger_entries')).rows).toHaveLength(1)
  await as('asha', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'typo')`)
  expect((await as('asha', 'select * from active_ledger_entries')).rows).toHaveLength(0)
})

it('needs exactly one loan per entry', async () => {
  await expect(as('asha', `insert into ledger_entries (kind, amount_paise, paid_on) values ('interest', 1, '2026-02-15')`)).rejects.toThrow(/check constraint/)
  await expect(as('asha', `insert into ledger_entries (loan_id, bank_loan_id, kind, amount_paise, paid_on) values ('${L}', '${K}', 'interest', 1, '2026-02-15')`)).rejects.toThrow(/check constraint/)
})

it('refuses a payment dated before its loan', async () => {
  await expect(as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'interest', 1, '2026-01-14')`)).rejects.toThrow(/before the loan started/)
  await expect(as('asha', `insert into ledger_entries (bank_loan_id, kind, amount_paise, paid_on) values ('${K}', 'interest', 1, '2025-12-31')`)).rejects.toThrow(/before the loan started/)
})

it('caps funding at both loans', async () => {
  await expect(as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 601)`)).rejects.toThrow(/exceeds the bank loan/)
  await expect(as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 1001)`)).rejects.toThrow(/exceeds the loan given/)
  await as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 600)`)
})

it('lets repaid bank money be lent again', async () => {
  const L2 = '00000000-0000-4000-8000-000000000009'
  await as('asha', `insert into loans (id, borrower_id, principal_paise, annual_bps, start_date) values ('${L2}', '${B}', 600, 2400, '2026-01-15')`)
  await as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 600)`)
  await expect(as('asha', `insert into funding_links values ('${L2}', '${K}', 'asha', 600)`)).rejects.toThrow(/exceeds the bank loan/)
  await as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'principal', 1000, '2026-03-15')`)
  await as('asha', `insert into funding_links values ('${L2}', '${K}', 'asha', 600)`)
})

it('accepts only small photos and PDFs as proof, on your own loans', async () => {
  await expect(as('asha', proof('text/html'))).rejects.toThrow(/check constraint/)
  await expect(as('asha', proof('image/jpeg', `convert_to(repeat('x', 4194305), 'UTF8')`))).rejects.toThrow(/check constraint/)
  await expect(as('ravi', proof())).rejects.toThrow(/foreign key/)
  await as('asha', proof('application/pdf'))
  await expect(as('asha', `update documents set file_name = 'x'`)).rejects.toThrow(/permission denied/)
})

it('needs the details each kind of repayment depends on', async () => {
  const add = (columns: string, values: string) => as('asha', `insert into bank_loans (bank_name, principal_paise, annual_bps, start_date, ${columns}) values ('B', 1, 1, '2026-01-01', ${values})`)
  await expect(add('repayment', `'emi'`)).rejects.toThrow(/repayment_details/)
  await expect(add('repayment', `'bullet'`)).rejects.toThrow(/repayment_details/)
  await expect(add('repayment, ends_on', `'bullet', '2025-12-31'`)).rejects.toThrow(/dates_in_order/)
  await add('repayment, first_due_on, emi_paise, emi_months', `'emi', '2026-02-05', 5, 12`)
})

it('deletes a mistaken loan only while it has no payments', async () => {
  const L2 = '00000000-0000-4000-8000-000000000009'
  await as('asha', `insert into loans (id, borrower_id, principal_paise, annual_bps, start_date) values ('${L2}', '${B}', 100, 2400, '2026-01-15')`)
  await as('asha', `insert into funding_links values ('${L2}', '${K}', 'asha', 100)`)
  await as('asha', `delete from loans where id = '${L2}'`)
  expect((await as('asha', 'select * from funding_links')).rows).toHaveLength(0)
  await expect(as('asha', `delete from loans where id = '${L}'`)).rejects.toThrow(/foreign key/)
})

it('deletes everything an owner has when their account goes', async () => {
  await as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 100)`)
  await as('asha', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'typo')`)
  await db.exec(`reset role; delete from auth."user" where id = 'asha'`)
  expect((await db.query('select * from ledger_entries')).rows).toHaveLength(0)
})
