import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, expect, it } from 'vitest'

const B = '00000000-0000-4000-8000-00000000000b'
const L = '00000000-0000-4000-8000-000000000001'
const K = '00000000-0000-4000-8000-000000000002'
const E1 = '00000000-0000-4000-8000-000000000003'
let db: PGlite
const proof = (mime = 'image/jpeg', content = `'\\xffd8ffe0'`) =>
  `insert into documents (loan_id, kind, file_name, mime_type, content) values ('${L}', 'promissory_note', 'note.jpg', '${mime}', ${content})`

async function as(user: string, sql: string) {
  await db.exec(`reset role; select set_config('test.uid', '${user}', false); set role authenticated;`)
  return db.query<any>(sql)
}

beforeAll(async () => {
  db = new PGlite()
  // Stand-in for what Amplify provides; the real stack is checked in phase 2.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth."user" (id text primary key);
    create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges revoke execute on functions from public;`) // as strict as the real one, so a missing grant shows here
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
  await as('asha', `insert into rate_changes (bank_loan_id, annual_bps, changed_on) values ('${K}', 1000, '2026-03-01')`)
  for (const t of ['borrowers', 'loans', 'bank_loans', 'funding_links', 'ledger_entries', 'ledger_reversals', 'documents', 'rate_changes']) {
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
  await expect(as('asha', proof('application/pdf'))).rejects.toThrow(/check constraint/) // a photo that says it is a PDF
  await as('asha', proof('application/pdf', `'%PDF-1.7'`))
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

it('keeps the assistant, keys and connections private, and only the owner of the app can approve Pro', async () => {
  const chat = '00000000-0000-4000-8000-0000000000aa'
  await as('asha', `insert into assistant_chats (id, title) values ('${chat}', 'When do I reach zero?')`)
  await as('asha', `insert into assistant_answers (chat_id, question, answer, checked) values ('${chat}', 'q', 'a', true)`)
  await as('asha', `insert into ai_keys (provider, last4, sealed) values ('groq', '1234', 'x')`)
  await as('asha', `insert into pro_requests (owner_id) values ('asha')`)
  for (const t of ['assistant_chats', 'assistant_answers', 'ai_keys', 'pro_requests']) expect((await as('ravi', `select * from ${t}`)).rows, t).toHaveLength(0)
  await expect(as('ravi', `insert into assistant_answers (chat_id, question, answer, checked) values ('${chat}', 'q', 'a', true)`)).rejects.toThrow(/foreign key/)

  await expect(as('asha', `update pro_requests set approved_at = now()`)).rejects.toThrow(/permission denied/)
  await expect(as('ravi', `insert into pro_requests (owner_id, approved_at) values ('ravi', now())`)).rejects.toThrow(/permission denied/)
  await expect(as('asha', `insert into assistant_usage (kind, n) values ('question', 1)`)).rejects.toThrow(/row-level security/)
  await db.exec(`reset role; update pro_requests set approved_at = now()`)
  await as('asha', `insert into assistant_usage (kind, n) values ('question', 1)`)
  await expect(as('asha', `insert into assistant_usage (kind, n) values ('question', 1)`)).rejects.toThrow(/duplicate key/)
  await expect(as('asha', `insert into assistant_usage (kind, n) values ('question', 41)`)).rejects.toThrow(/check constraint/)
  await expect(as('asha', `delete from assistant_usage`)).rejects.toThrow(/permission denied/)

  await as('asha', `delete from assistant_chats`)
  expect((await as('asha', 'select * from assistant_answers')).rows).toHaveLength(0)
})

it('lets a connected app read one book, without private details, until it is disconnected', async () => {
  const anon = async (sql: string) => {
    await db.exec(`reset role; select set_config('test.uid', '', false); set role anon`)
    return (await db.query<any>(sql)).rows[0]
  }
  // The example pair from RFC 7636.
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
  await as('asha', `update borrowers set phone = '9876543210', place = 'kavali'`)
  await as('asha', `update loans set pledged = 'gold chain', guarantor = 'uncle'`)
  await as('ravi', `insert into borrowers (name) values ('Other')`)
  const allow = async () => (await as('asha', `select allow_connection('Claude', 'client', 'https://claude.ai/cb', '${challenge}') as code`)).rows[0].code
  const redeem = (code: string, v = verifier, client = 'client', to = 'https://claude.ai/cb') => anon(`select redeem_code('${code}', '${v}', '${client}', '${to}') as token`)

  const code = await allow()
  expect((await redeem(code, 'wrong')).token).toBeNull()
  expect((await redeem(code, verifier, 'other')).token).toBeNull()
  expect((await redeem(code, verifier, 'client', 'https://evil.example/cb')).token).toBeNull()
  expect((await anon(`select shared_book('${code}') as book`)).book).toBeNull() // a code is not a token
  const { token } = await redeem(code)
  expect((await redeem(code)).token).toBeNull() // works once

  const { book } = await anon(`select shared_book('${token}') as book`)
  expect(book.borrowers).toEqual([{ id: B, name: 'test borrower' }])
  expect([book.loans.length, book.bankLoans.length, book.entries.length]).toEqual([1, 1, 1])
  expect(JSON.stringify(book)).not.toMatch(/9876543210|"notes?"|other|kavali|gold chain|uncle/)
  await expect(anon('select * from connections')).rejects.toThrow(/permission denied/)
  await expect(anon(`select allow_connection('x', 'x', 'x', '${challenge}')`)).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'select secret_hash from connections')).rejects.toThrow(/permission denied/)
  expect((await as('ravi', 'select id from connections')).rows).toHaveLength(0)

  const both = [await allow(), await allow()] // two apps approved at the same moment
  for (const each of both) expect((await redeem(each)).token).not.toBeNull()

  await db.exec(`reset role; update connections set expires_at = now() - interval '1 second'`)
  expect((await anon(`select shared_book('${token}') as book`)).book).toBeNull()
  const second = (await redeem(await allow())).token
  expect((await as('asha', 'select id from connections')).rows).toHaveLength(1) // the expired ones are cleared away
  await as('asha', 'delete from connections')
  expect((await anon(`select shared_book('${second}') as book`)).book).toBeNull()
})

it('keeps names tidy, and lets two people share one', async () => {
  await as('asha', `insert into borrowers (name) values (E'  RAVI \\u202E  Kumar\\t'), ('ravi kumar'), ('రవి కుమార్')`)
  expect((await as('asha', `select name from borrowers where id <> '${B}' order by created_at, name`)).rows.map((r) => r.name)).toEqual(['ravi kumar', 'ravi kumar', 'రవి కుమార్'])
  await as('asha', `update borrowers set name = 'New  NAME' where id = '${B}'`)
  expect((await as('asha', `select name from borrowers where id = '${B}'`)).rows[0].name).toBe('new name')
  await expect(as('asha', `insert into borrowers (name) values (E'\\u200B \\u202E')`)).rejects.toThrow(/check constraint/)
})

it('numbers every loan of one owner, whoever it is for', async () => {
  const add = (user: string, borrower: string) => as(user, `insert into loans (borrower_id, number, principal_paise, annual_bps, start_date) values ('${borrower}', 99, 1, 1, '2026-01-01') returning number`)
  expect((await add('asha', B)).rows[0].number).toBe(2)
  expect((await add('asha', B)).rows[0].number).toBe(3)
  const other = (await as('ravi', `insert into borrowers (name) values ('x') returning id`)).rows[0].id
  expect((await add('ravi', other)).rows[0].number).toBe(1)
  await expect(as('asha', 'update loans set number = 7')).rejects.toThrow(/permission denied/)
  await as('asha', `update loans set ends_on = '2027-01-15', pledged = 'gold chain', guarantor = 'uncle' where id = '${L}'`)
  await expect(as('asha', `update loans set ends_on = '2026-01-15' where id = '${L}'`)).rejects.toThrow(/check constraint/)
})

it('closes a loan once, after its last entry, and then takes no more entries until it is reopened', async () => {
  const close = (user: string, on: string, column = 'loan_id', id = L, reason = 'settled') => as(user, `insert into closings (${column}, reason, closed_on) values ('${id}', '${reason}', '${on}')`)
  await expect(close('asha', '2026-02-14')).rejects.toThrow(/out of range/) // before the payment on the 15th
  await expect(close('asha', '2999-01-01')).rejects.toThrow(/out of range/)
  await expect(close('ravi', '2026-03-01')).rejects.toThrow(/foreign key/)
  await expect(close('asha', '2026-03-01', 'bank_loan_id', K, 'written_off')).rejects.toThrow(/check constraint/)
  await close('asha', '2026-03-01')
  await expect(close('asha', '2026-03-01')).rejects.toThrow(/duplicate key/)
  await expect(as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'interest', 1, '2026-02-20')`)).rejects.toThrow(/loan is closed/)
  await expect(as('asha', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'typo')`)).rejects.toThrow(/loan is closed/)
  await as('asha', 'delete from closings')
  await as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on, mode) values ('${L}', 'interest', 1, '2026-02-20', 'upi')`)
})

it('refuses impossible dates', async () => {
  const lend = (day: string) => as('asha', `insert into loans (borrower_id, principal_paise, annual_bps, start_date) values ('${B}', 1, 1, ${day})`)
  await expect(lend(`'1949-12-31'`)).rejects.toThrow(/out of range/)
  await expect(lend('current_date + 3')).rejects.toThrow(/out of range/)
  await expect(as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'interest', 1, current_date + 3)`)).rejects.toThrow(/in the future/)
})

it('keeps one small photo per person, and only for your own people', async () => {
  const add = (user: string, borrower: string, content = `'\\xffd8ffe0'`) => as(user, `insert into photos (borrower_id, content) values (${borrower}, ${content})`)
  await add('asha', `'${B}'`)
  await add('asha', 'null') // the owner's own picture
  await expect(add('asha', `'${B}'`)).rejects.toThrow(/duplicate key/)
  await expect(add('asha', 'null')).rejects.toThrow(/duplicate key/)
  await expect(add('ravi', `'${B}'`)).rejects.toThrow(/foreign key/)
  await expect(add('ravi', 'null', `'<svg onload=alert(1)>'`)).rejects.toThrow(/check constraint/)
  await expect(add('ravi', 'null', `'\\xffd8ff'::bytea || convert_to(repeat('x', 60000), 'UTF8')`)).rejects.toThrow(/check constraint/)
  expect((await as('ravi', 'select * from photos')).rows).toHaveLength(0)
})

it('gives each owner their whole book, and no one another owner\'s', async () => {
  await as('asha', `insert into follow_ups (loan_id, kind, promised_on) values ('${L}', 'promise', '2026-04-01')`)
  await as('asha', `insert into lender_profiles (business, most_vaddi) values ('Asha Finance', 300)`)
  const { book } = (await as('asha', 'select my_book() as book')).rows[0]
  expect([book.borrowers.length, book.loans.length, book.bankLoans.length, book.entries.length, book.followUps.length]).toEqual([1, 1, 1, 1, 1])
  expect(book.lender.business).toBe('Asha Finance')
  const empty = (await as('ravi', 'select my_book() as book')).rows[0].book
  expect(Object.values(empty).every((part) => part === null || Object.keys(part as object).length === 0)).toBe(true)
  await expect(as('ravi', `select book_of('asha')`)).rejects.toThrow(/permission denied/)
  await db.exec('reset role; set role anon')
  await expect(db.query('select my_book()')).rejects.toThrow(/permission denied/)
  await expect(as('ravi', `insert into follow_ups (loan_id, kind) values ('${L}', 'call')`)).rejects.toThrow(/foreign key/)
  await expect(as('asha', `insert into follow_ups (loan_id, kind) values ('${L}', 'promise')`)).rejects.toThrow(/check constraint/)
})

it('keeps consent as a history, and messages and alerts private', async () => {
  await as('asha', `insert into consents (topic, version, given) values ('ai', '1', true)`)
  const agreed = async () => (await as('asha', 'select my_book() as book')).rows[0].book.agreed
  await as('asha', `insert into consents (topic, version, given) values ('terms', '2', true)`)
  expect(await agreed()).toEqual({ ai: '1', terms: '2' })
  await as('asha', `insert into consents (topic, version, given) values ('ai', '1', false)`) // taken back
  expect(await agreed()).toEqual({ terms: '2' })
  await expect(as('ravi', `select agreed_by('asha')`)).rejects.toThrow(/permission denied/)
  await as('asha', `insert into feedback (kind, message) values ('problem', 'It broke')`)
  await expect(as('asha', 'update consents set given = false')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from consents')).rejects.toThrow(/permission denied/)
  await expect(as('asha', `insert into consents (topic, version, given, created_at) values ('ai', '1', true, '2020-01-01')`)).rejects.toThrow(/permission denied/)

  const save = (user: string, endpoint: string) => as(user, `select save_push('${endpoint}', 'k', 'a', 'te')`)
  await expect(save('asha', 'https://169.254.169.254/latest')).rejects.toThrow(/check constraint/)
  await expect(save('asha', 'https://fcm.googleapis.com.evil.example/x')).rejects.toThrow(/check constraint/)
  await save('asha', 'https://fcm.googleapis.com/fcm/send/1')
  await save('ravi', 'https://fcm.googleapis.com/fcm/send/1') // the next person to use this browser
  expect((await as('asha', 'select * from push_subscriptions')).rows).toHaveLength(0)
  expect((await as('ravi', 'select * from push_subscriptions')).rows).toHaveLength(1)
  for (const t of ['consents', 'feedback', 'lender_profiles', 'closings']) expect((await as('ravi', `select * from ${t}`)).rows, t).toHaveLength(0)
  await expect(as('ravi', 'select * from alert_days')).rejects.toThrow(/permission denied/)
})

it('stops one account from filling the database', async () => {
  await expect(as('asha', `insert into consents (topic, version, given) select 'ai', '1', true from generate_series(1, 201)`)).rejects.toThrow(/limit reached/)
  await as('asha', `insert into consents (topic, version, given) select 'ai', '1', true from generate_series(1, 200)`)
  await expect(as('asha', `insert into consents (topic, version, given) values ('ai', '1', true)`)).rejects.toThrow(/limit reached/)
  await as('ravi', `insert into consents (topic, version, given) values ('ai', '1', true)`)
  await db.exec('reset role; create trigger small after insert on documents referencing new table as added for each statement execute function check_storage(5)')
  await as('asha', proof())
  await expect(as('asha', proof())).rejects.toThrow(/limit reached/)
  await db.exec('reset role; drop trigger small on documents')
})

it('lets the rate of a loan change on either side, but only on one at a time', async () => {
  await as('asha', `insert into rate_changes (loan_id, annual_bps, changed_on) values ('${L}', 1800, '2026-03-01')`)
  await expect(as('asha', `insert into rate_changes (loan_id, annual_bps, changed_on) values ('${L}', 1200, '2026-03-01')`)).rejects.toThrow(/duplicate key/)
  await expect(as('asha', `insert into rate_changes (loan_id, bank_loan_id, annual_bps, changed_on) values ('${L}', '${K}', 1800, '2026-04-01')`)).rejects.toThrow(/check constraint/)
  await expect(as('ravi', `insert into rate_changes (loan_id, annual_bps, changed_on) values ('${L}', 1, '2026-04-01')`)).rejects.toThrow(/foreign key/)
  expect((await as('asha', `select my_book()->'rates' as rates`)).rows[0].rates).toMatchObject([{ loan_id: L, annual_bps: 1800 }])
})

it('erases a person everywhere, and keeps the amounts', async () => {
  const chat = '00000000-0000-4000-8000-00000000000c'
  await as('asha', `insert into assistant_chats (id, title) values ('${chat}', 'What does Test Borrower owe?'), (gen_random_uuid(), 'When do I come to zero?')`)
  await as('asha', `update loans set guarantor = 'Someone', pledged = 'Gold', notes = 'Cousin' where id = '${L}'`)
  await as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on, note) values ('${L}', 'interest', 20, '2026-03-15', 'from Test Borrower''s wife')`)
  await as('asha', proof())
  await expect(as('ravi', `select erase_person('${B}', 'removed')`)).rejects.toThrow(/no such person/)
  await as('asha', `select erase_person('${B}', 'Removed person')`)
  const { book } = (await as('asha', 'select my_book() as book')).rows[0]
  expect(book.borrowers).toMatchObject([{ name: 'removed person', phone: null }])
  expect(book.loans).toMatchObject([{ principal_paise: 1000, guarantor: null, pledged: null, notes: null }])
  expect(book.entries).toMatchObject([{ amount_paise: 20 }, { amount_paise: 20, note: null }])
  expect(book.documents).toEqual([])
  expect((await as('asha', 'select title from assistant_chats')).rows).toEqual([{ title: 'When do I come to zero?' }])
  expect(JSON.stringify(book).toLowerCase()).not.toContain('test borrower')
})
