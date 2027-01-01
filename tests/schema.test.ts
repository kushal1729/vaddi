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
    create table auth."user" (id text primary key, name text not null default '', email text, "emailVerified" boolean not null default true, "createdAt" timestamptz not null default now());
    create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges revoke execute on functions from public;`) // as strict as the real one, so a missing grant shows here
  for (const f of readdirSync('apps/web/migrations').sort()) await db.exec(readFileSync(`apps/web/migrations/${f}`, 'utf8'))
})

beforeEach(async () => {
  await db.exec(`reset role; truncate auth."user" cascade; insert into auth."user" (id, name, email) values ('asha', 'Asha', 'asha@example.com'), ('ravi', 'Ravi', 'ravi@example.com')`)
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

it('keeps the ledger append-only', async () => {
  await expect(as('asha', 'update ledger_entries set amount_paise = 1')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from ledger_entries')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from ledger_reversals')).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'delete from loans')).rejects.toThrow(/permission denied/)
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

it('deletes a loan with everything on it, and brings it back', async () => {
  const book = async (who = 'asha') => (await as(who, 'select my_book() as b')).rows[0].b
  await as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 600)`)
  await as('asha', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'typo')`)
  await as('asha', `insert into follow_ups (loan_id, kind) values ('${L}', 'call')`)
  await as('asha', proof())
  await as('ravi', `select delete_loan('${L}')`) // not theirs
  expect((await book()).loans).toHaveLength(1)

  await as('asha', `select delete_loan('${L}')`)
  const without = await book()
  for (const part of ['loans', 'links', 'entries', 'reversals', 'followUps', 'documents']) expect(without[part], part).toEqual([])
  expect(without.bankLoans).toHaveLength(1)
  expect(without.deleted).toMatchObject([{ id: L, side: 'lent', name: 'test borrower', number: 1, principal_paise: 1000 }])
  await expect(as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'interest', 1, '2026-02-15')`)).rejects.toThrow(/loan is deleted/)
  await expect(as('asha', proof())).rejects.toThrow(/loan is deleted/)

  // Its bank money is free for another loan now, so the old link does not come back.
  const L2 = '00000000-0000-4000-8000-000000000009'
  await as('asha', `insert into loans (id, borrower_id, principal_paise, annual_bps, start_date) values ('${L2}', '${B}', 600, 2400, '2026-01-15')`)
  await as('asha', `insert into funding_links values ('${L2}', '${K}', 'asha', 600)`)
  await as('ravi', `select restore_loan('${L}')`)
  expect((await book()).loans).toHaveLength(1)
  await as('asha', `select restore_loan('${L}')`)
  const back = await book()
  expect([back.loans, back.entries, back.reversals, back.followUps, back.documents, back.deleted].map((rows) => rows.length)).toEqual([2, 1, 1, 1, 1, 0])
  expect(back.links).toMatchObject([{ loan_id: L2 }])
  // Where it still fits, it does.
  await as('asha', `select delete_loan('${L2}')`)
  await as('asha', `select restore_loan('${L2}')`)
  expect((await book()).links).toMatchObject([{ loan_id: L2, amount_paise: 600 }])
  // The bank loan can go and come back too. Its money counts as the lender's own meanwhile.
  await as('asha', `select delete_loan('${K}')`)
  expect(await book()).toMatchObject({ bankLoans: [], links: [], deleted: [{ id: K, side: 'owe', name: 'Test Bank' }] })
  await as('asha', `select restore_loan('${K}')`)
  expect((await book()).links).toHaveLength(1)
})

it('erases a deleted loan for good: when asked, after 30 days, or with its person', async () => {
  await as('asha', `insert into ledger_reversals (entry_id, reason) values ('${E1}', 'typo')`)
  const left = async () => (await db.query<any>(`select (select count(*)::int from loans) as loans, (select count(*)::int from ledger_entries) as entries`)).rows[0]
  await as('asha', `select erase_loan('${L}')`) // only once it was deleted
  await db.exec('reset role')
  expect(await left()).toEqual({ loans: 1, entries: 1 })
  await as('asha', `select delete_loan('${L}')`)
  await as('ravi', `select erase_loan('${L}')`)
  await db.exec(`reset role; select erase_old_loans()`)
  expect(await left()).toEqual({ loans: 1, entries: 1 })
  await db.exec(`begin; update loans set deleted_at = now() - interval '31 days'; select erase_old_loans()`)
  expect(await left()).toEqual({ loans: 0, entries: 0 })
  await db.exec('rollback')
  await as('asha', `begin; select erase_loan('${L}')`).catch(() => {})
  await db.exec('rollback')
  await as('asha', `select erase_loan('${L}')`)
  await db.exec('reset role')
  expect(await left()).toEqual({ loans: 0, entries: 0 })

  const L2 = '00000000-0000-4000-8000-000000000009'
  await as('asha', `insert into loans (id, borrower_id, principal_paise, annual_bps, start_date) values ('${L2}', '${B}', 100, 2400, '2026-01-15')`)
  await expect(as('asha', 'delete from borrowers')).rejects.toThrow(/foreign key/)
  await as('asha', `select delete_loan('${L2}')`)
  await as('asha', 'delete from borrowers')
  await db.exec('reset role')
  expect(await left()).toEqual({ loans: 0, entries: 0 })
  for (const call of [`erase_loans('{}')`, 'erase_old_loans()', 'count_rows()', `in_use('${K}')`, `deleted_of('asha')`]) await expect(as('asha', `select ${call}`), call).rejects.toThrow(/permission denied/)
  await db.exec('reset role; select count_rows()')
})

it('corrects a payment in one step', async () => {
  const correct = (who: string, corrects: string, more = '') => as(who, `insert into ledger_entries (loan_id, kind, amount_paise, paid_on, corrects_id${more && ', payment_id'}) values ('${L}', 'interest', 15, '2026-02-15', '${corrects}'${more && `, '${more}'`})`)
  const wrong = (await as('asha', 'select payment_id from ledger_entries')).rows[0].payment_id
  await expect(correct('ravi', wrong)).rejects.toThrow(/foreign key|already changed/)
  await expect(correct('asha', K)).rejects.toThrow(/already changed/) // no such payment
  await expect(correct('asha', wrong, wrong)).rejects.toThrow(/check constraint/)
  // Interest and principal are two rows of one payment.
  await as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on, corrects_id, payment_id) values ('${L}', 'interest', 15, '2026-02-15', '${wrong}', '${K}'), ('${L}', 'principal', 5, '2026-02-15', '${wrong}', '${K}')`)
  expect((await as('asha', 'select kind, amount_paise from active_ledger_entries order by kind')).rows).toEqual([{ kind: 'interest', amount_paise: 15 }, { kind: 'principal', amount_paise: 5 }])
  expect((await as('asha', 'select entry_id, reason from ledger_reversals')).rows).toEqual([{ entry_id: E1, reason: 'corrected' }])
  await expect(correct('asha', wrong)).rejects.toThrow(/already changed/) // as another device might try
  await correct('asha', K) // the corrected one can be corrected again
  expect((await as('asha', 'select amount_paise from active_ledger_entries')).rows).toEqual([{ amount_paise: 15 }])
})

it('corrects the terms of a loan only while they fit what is on it', async () => {
  const change = (set: string, id = L, table = 'loans') => as('asha', `update ${table} set ${set} where id = '${id}'`)
  await as('ravi', `update loans set principal_paise = 5`) // not theirs: changes nothing
  await change(`principal_paise = 2000, annual_bps = 1800, start_date = '2026-02-01', compounding = 'yearly'`)
  expect((await as('asha', 'select principal_paise, annual_bps, compounding from loans')).rows).toEqual([{ principal_paise: 2000, annual_bps: 1800, compounding: 'yearly' }])
  await expect(change(`start_date = '2026-02-16'`)).rejects.toThrow(/older than the start/) // the payment of 15 February
  await expect(change(`start_date = '2100-01-01'`)).rejects.toThrow(/out of range/)
  await expect(change(`owner_id = 'ravi'`)).rejects.toThrow(/permission denied/)
  await expect(change('number = 7')).rejects.toThrow(/permission denied/)
  await expect(change('deleted_at = null')).rejects.toThrow(/permission denied/)
  await as('asha', `insert into funding_links values ('${L}', '${K}', 'asha', 500)`)
  await expect(change('principal_paise = 499')).rejects.toThrow(/linked to it/)
  await expect(change('principal_paise = 499', K, 'bank_loans')).rejects.toThrow(/linked to it/)
  await change('principal_paise = 500', K, 'bank_loans')
  await change(`repayment = 'emi', emi_months = 12, emi_paise = 50`, K, 'bank_loans')
  await as('asha', `insert into closings (loan_id, reason, closed_on) values ('${L}', 'settled', '2026-03-01')`)
  await expect(change('principal_paise = 3000')).rejects.toThrow(/loan is closed/)
  await change(`notes = 'x'`) // not one of the terms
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
  await as('asha', 'select request_pro()')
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

it('lets the owner renew and relabel a bank loan', async () => {
  const set = (user: string, change: string) => as(user, `update bank_loans set ${change} where id = '${K}' returning id`)
  expect((await set('asha', `bank_name = 'New Bank', kind = 'home', ends_on = '2027-01-01'`)).rows).toHaveLength(1)
  expect((await set('ravi', `bank_name = 'x'`)).rows).toHaveLength(0)
  await expect(set('asha', `ends_on = '2026-01-01'`)).rejects.toThrow(/check constraint/) // not after the day it began
  await expect(set('asha', `bank_name = ' '`)).rejects.toThrow(/check constraint/)
  await expect(set('asha', `owner_id = 'ravi'`)).rejects.toThrow(/permission denied/)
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
  // One year typed with five digits used to lock its owner out of the whole book.
  const loan = (more: string, value: string) => as('asha', `insert into loans (borrower_id, principal_paise, annual_bps, start_date, ${more}) values ('${B}', 1, 1, '2026-01-01', ${value})`)
  const bank = (columns: string, values: string) => as('asha', `insert into bank_loans (bank_name, annual_bps, start_date, principal_paise, repayment, ${columns}) values ('x', 1, '2026-01-01', ${values})`)
  for (const far of [`'20266-01-01'`, `'infinity'`]) {
    for (const column of ['ends_on', 'note_until']) await expect(loan(column, far), column).rejects.toThrow(/too far/)
    await expect(as('asha', `update loans set ends_on = ${far} where id = '${L}'`)).rejects.toThrow(/too far/)
    await expect(bank('first_due_on', `1, 'interest', ${far}`)).rejects.toThrow(/too far/)
    await expect(bank('ends_on', `1, 'bullet', ${far}`)).rejects.toThrow(/too far/)
    await expect(as('asha', `insert into rate_changes (loan_id, annual_bps, changed_on) values ('${L}', 1, ${far})`)).rejects.toThrow(/too far/)
    await expect(as('asha', `insert into follow_ups (loan_id, kind, promised_on) values ('${L}', 'promise', ${far})`)).rejects.toThrow(/too far/)
    await expect(as('asha', `insert into lender_profiles (licence_until) values (${far})`)).rejects.toThrow(/too far/)
  }
  await loan('ends_on, note_until', `'2199-12-31', '2199-12-31'`)
})

it('refuses amounts too large to add up exactly', async () => {
  const most = 1e13
  const lend = (amount: number) => as('asha', `insert into loans (borrower_id, principal_paise, annual_bps, start_date) values ('${B}', ${amount}, 1, '2026-01-01')`)
  await lend(most)
  await expect(lend(most + 1)).rejects.toThrow(/too large/)
  await expect(as('asha', `insert into bank_loans (bank_name, principal_paise, annual_bps, start_date, repayment, first_due_on) values ('x', ${most + 1}, 1, '2026-01-01', 'interest', '2026-02-01')`)).rejects.toThrow(/too large/)
  await expect(as('asha', `insert into ledger_entries (loan_id, kind, amount_paise, paid_on) values ('${L}', 'interest', ${most + 1}, '2026-03-01')`)).rejects.toThrow(/too large/)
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
  const { account, ...empty } = (await as('ravi', 'select my_book() as book')).rows[0].book
  expect(account).toEqual({ phone: null, admin: null })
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

it('erases a short name without touching words that only contain it', async () => {
  await as('asha', `update borrowers set name = 'om' where id = '${B}'`)
  const about = ['What does Om owe?', 'Omki enta ivvali', `Is Om's vaddi late?`, 'om garu', 'Does (OM) pay?'], other = ['When does my home loan end?', 'What income did I get?', 'omelette']
  for (const title of [...about, ...other]) await as('asha', `insert into assistant_chats (title) values ('${title.replace(/'/g, "''")}')`)
  await as('asha', `select erase_person('${B}', 'removed')`)
  expect((await as('asha', 'select title from assistant_chats order by title')).rows.map((row) => row.title).sort()).toEqual([...other].sort())

  // In other scripts endings join the name, so any place counts. Marks that mean something in a pattern are only letters here.
  await as('asha', `update borrowers set name = 'రవి' where id = '${B}'`)
  await as('asha', `insert into assistant_chats (title) values ('రవికి ఎంత ఇవ్వాలి?')`)
  await as('asha', `select erase_person('${B}', 'a.(b')`)
  await as('asha', `insert into assistant_chats (title) values ('axxb'), ('about a.(b today')`)
  await as('asha', `select erase_person('${B}', 'removed')`)
  expect((await as('asha', 'select title from assistant_chats')).rows.map((row) => row.title).sort()).toEqual([...other, 'axxb'].sort())
})

it('sends a connected app back only to the web or this computer', async () => {
  const allow = (address: string) => as('asha', `select allow_connection('x', 'x', '${address}', '${'c'.repeat(43)}') as code`)
  for (const good of ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3118/callback', 'http://127.0.0.1/', 'http://[::1]:80/x', 'http://localhost']) expect((await allow(good)).rows[0].code, good).toBeTruthy()
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://evil.example/', 'http://localhost.evil.example/', 'file:///c:/', '']) await expect(allow(bad), bad).rejects.toThrow(/redirect_is_web/)
})

it('keeps a number to sign in with private, and lets nobody learn who else uses it', async () => {
  const phone = (who: string, number: string) => as(who, `insert into sign_in_phones (phone) values ('${number}')`)
  for (const wrong of ['98765', '+919876543210', '0919876543210', '91 9876543210']) await expect(phone('asha', wrong), wrong).rejects.toThrow(/check constraint/)
  await phone('asha', '919876543210')
  await phone('ravi', '919876543210') // no error, which would tell that somebody has it
  expect((await as('ravi', 'select owner_id from sign_in_phones')).rows).toEqual([{ owner_id: 'ravi' }])
  await expect(as('ravi', `insert into sign_in_phones (owner_id, phone) values ('asha', '919876543210')`)).rejects.toThrow(/row-level security/)
  expect((await as('asha', 'select my_book() as b')).rows[0].b.account).toEqual({ phone: '919876543210', admin: null })
  await as('asha', `update sign_in_phones set phone = '447911123456'`)
  await as('asha', 'delete from sign_in_phones')

  await expect(as('asha', `select may_try('x', 5)`)).rejects.toThrow(/permission denied/)
  await expect(as('asha', 'select * from sign_in_tries')).rejects.toThrow(/permission denied/)
  await db.exec('reset role')
  const tries = async (who: string) => (await db.query<any>(`select may_try('${who}', 3) as ok`)).rows[0].ok
  expect([await tries('a'), await tries('a'), await tries('a'), await tries('a'), await tries('b')]).toEqual([true, true, true, false, true])
  await db.exec(`update sign_in_tries set tried_at = now() - interval '16 minutes'`)
  expect(await tries('a')).toBe(true)
})

it('lets admins run the app without seeing anyone\'s book, and nobody else', async () => {
  const calls = [`admin_overview('Asia/Kolkata')`, `admin_users('', 'all', 0)`, 'admin_ai()', 'admin_messages(false)', 'admin_history()', `admin_act('pro_given', 'asha')`, `admin_act('admin_added', 'asha')`]
  for (const call of calls) await expect(as('asha', `select ${call}`), call).rejects.toThrow(/only for admins/)
  for (const sql of [`insert into admins (user_id) values ('asha')`, `select make_admin('asha@example.com')`, 'select * from admin_log', `insert into active_days values ('asha', current_date, 'web', '1', 'en')`, 'select tidy_up()', 'update feedback set handled_at = now()'])
    await expect(as('asha', sql), sql).rejects.toThrow(/permission denied/)
  expect((await as('asha', `select is_admin() as me, may_manage('ravi') as may`)).rows).toEqual([{ me: false, may: false }])
  await db.exec('reset role')
  await expect(db.query(`select make_admin('nobody@example.com')`)).rejects.toThrow(/no account/)
  await db.query(`select make_admin(' Ravi@example.com')`)
  await db.query(`select make_admin('ravi@example.com')`)

  const act = (action: string, about = 'asha') => as('ravi', `select admin_act('${action}', '${about}')`)
  const users = async (find = '', state = 'all', page = 0) => (await as('ravi', `select admin_users('${find}', '${state}', ${page}) as u`)).rows[0].u
  await as('asha', `select request_pro()`)
  await as('asha', `insert into feedback (kind, message) values ('problem', 'It does not open')`)
  await as('asha', `insert into sign_in_phones (phone) values ('919876543210')`)
  await as('asha', `select was_here('android', '0.1.0', 'te')`)
  await as('asha', `select was_here('android', '0.1.0', 'te')`)
  await expect(as('asha', `select was_here('fridge', '0.1.0', 'te')`)).rejects.toThrow(/check constraint/)
  expect((await as('asha', 'select my_book() as b')).rows[0].b.account.admin).toBeNull()
  expect((await as('ravi', 'select my_book() as b')).rows[0].b.account.admin).toBe(2) // one request, one message

  const overview = (await as('ravi', `select admin_overview('Asia/Kolkata') as o`)).rows[0].o
  expect(overview).toMatchObject({
    people: { total: 2, week: 2, unconfirmed: 0 }, active: { today: 1, week: 1, month: 1 }, pro: { on: 0, waiting: 1 }, messages: 1,
    books: { people: 1, loans: 1, bank_loans: 1, entries: 1, files: 0, bytes: 0 }, apps: { android: 1 }, languages: { te: 1 }, countries: [],
    kept: { of: 0, back: 0 }, features: { assistant: 0, connected: 0, phone: 1 }, versions: [{ app: 'android', version: '0.1.0', people: 1 }],
  })
  expect(overview.days).toHaveLength(30)
  expect(overview.days.at(-1)).toMatchObject({ joined: 2, entries: 1, questions: 0 })
  expect((await users('ash')).users).toMatchObject([{ id: 'asha', email: 'asha@example.com', phone: '919876543210', pro: 'waiting', admin: false, suspended: false, loans: 1, entries: 1, questions: 0 }])
  expect(JSON.stringify(await users())).not.toContain('borrower') // counts only
  expect([(await users('98765 43210')).total, (await users('', 'waiting')).total, (await users('', 'pro')).total, (await users('', 'admins')).total, (await users('', 'all', 1)).users.length]).toEqual([1, 1, 0, 1, 0])

  await act('pro_refused')
  expect((await as('asha', 'select approved_at, refused_at is not null as refused from pro_requests')).rows).toEqual([{ approved_at: null, refused: true }])
  await as('asha', 'select request_pro()')
  expect((await users('', 'waiting')).total).toBe(1)
  await act('pro_given')
  await as('asha', 'select request_pro()') // changes nothing now
  await as('asha', `insert into assistant_usage (kind, n) values ('question', 1)`)
  await db.exec(`reset role; update assistant_usage set tokens = 1200`)
  const ai = (await as('ravi', 'select admin_ai() as a')).rows[0].a
  expect(ai.days.at(-1)).toMatchObject({ questions: 1, voice: 0, own: 0, tokens: 1200, unanswered: 0 })
  expect(ai.people).toMatchObject([{ id: 'asha', questions: 1, today: 1, tokens: 1200 }])
  await act('pro_taken')
  expect((await as('asha', 'select * from pro_requests')).rows).toEqual([])
  await expect(as('asha', `insert into assistant_usage (kind, n) values ('question', 2)`)).rejects.toThrow(/row-level security/)

  // Suspending cuts off connected apps and alerts. An admin has to be made an ordinary user first, and nobody can remove themselves.
  await as('asha', `select allow_connection('Claude', 'c', 'https://example.com', '${'x'.repeat(43)}')`)
  await act('suspended')
  expect((await as('asha', 'select id from connections')).rows).toEqual([])
  expect((await users('', 'suspended')).users).toMatchObject([{ id: 'asha', suspended: true }])
  await act('let_back')
  expect((await users('', 'suspended')).total).toBe(0)
  await act('admin_added')
  expect((await as('ravi', `select may_manage('asha') as may`)).rows).toEqual([{ may: false }])
  await expect(act('suspended')).rejects.toThrow(/not an admin/)
  await act('admin_removed')
  await expect(act('admin_removed', 'ravi')).rejects.toThrow(/not yourself/)
  await expect(act('nonsense')).rejects.toThrow(/case not found/)
  await expect(act('pro_given', 'nobody')).rejects.toThrow(/no such account/)
  expect((await as('ravi', `select may_manage('asha') as may`)).rows).toEqual([{ may: true }])

  const [message] = (await as('ravi', 'select admin_messages(false) as m')).rows[0].m
  expect(message).toMatchObject({ kind: 'problem', message: 'It does not open', email: 'asha@example.com' })
  await act('message_done', message.id)
  expect((await as('ravi', 'select admin_messages(false) as waiting, admin_messages(true) as done')).rows[0]).toMatchObject({ waiting: [], done: [{ id: message.id }] })
  const log = (await as('ravi', 'select admin_history() as h')).rows[0].h
  expect(log.map((line: any) => line.action)).toEqual(['message_done', 'admin_removed', 'admin_added', 'let_back', 'suspended', 'pro_taken', 'pro_given', 'pro_refused'])
  expect(log[1]).toMatchObject({ admin: 'ravi@example.com', about: 'asha@example.com' })

  // The daily clean-up keeps what is still needed.
  await db.exec(`reset role; update active_days set day = day - 401; insert into active_days values ('asha', current_date, 'web', '1', 'en'); select tidy_up()`)
  expect((await db.query('select app from active_days')).rows).toEqual([{ app: 'web' }])
  expect((await db.query<any>('select (select count(*)::int from loans) as loans, (select count(*)::int from assistant_usage) as used')).rows).toEqual([{ loans: 1, used: 1 }])
})
