import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { Database } from '@/db.types'
import type { Raw } from './book'

export type Db = ReturnType<typeof createClient<Database>>
let client: Db | undefined
/** Browser only: call it from an effect or an event handler. */
export function backend() {
  client ??= createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!)
  return client
}

type Result<T> = { data: T | null; error: { message: string } | null }

/** Reads every row: the API returns at most 1,000 at a time, and a short ledger would give wrong totals. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<Result<T[]>>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999)
    if (error) throw new Error(error.message)
    rows.push(...data!)
    if (data!.length < 1000) return rows
  }
}

/** On the server, pass a client that acts as the signed-in user. */
export async function loadRaw(db = backend()): Promise<Raw> {
  const [borrowers, loans, bankLoans, rates, links, entries, reversals, documents] = await Promise.all([
    readAll((a, b) => db.from('borrowers').select('*').order('name').order('id').range(a, b)),
    readAll((a, b) => db.from('loans').select('*').order('start_date', { ascending: false }).order('id').range(a, b)),
    readAll((a, b) => db.from('bank_loans').select('*').order('start_date', { ascending: false }).order('id').range(a, b)),
    readAll((a, b) => db.from('bank_rate_changes').select('*').order('changed_on').order('id').range(a, b)),
    readAll((a, b) => db.from('funding_links').select('*').order('loan_id').order('bank_loan_id').range(a, b)),
    readAll((a, b) => db.from('ledger_entries').select('*').order('paid_on').order('created_at').order('id').range(a, b)),
    readAll((a, b) => db.from('ledger_reversals').select('entry_id, reason').order('entry_id').range(a, b)),
    readAll((a, b) => db.from('documents').select('id, loan_id, bank_loan_id, kind, file_name, mime_type, size_bytes, created_at').order('created_at').order('id').range(a, b)),
  ])
  return { borrowers, loans, bankLoans, rates, links, entries, reversals, documents }
}

type Tables = Database['public']['Tables']
type Savable = 'borrowers' | 'loans' | 'bank_loans' | 'bank_rate_changes' | 'ledger_entries' | 'documents'
/**
 * Saves rows whose ids were made in the browser, all or none, so pressing the button again
 * after a lost reply cannot save them twice. If the details changed in between, it fails instead of
 * quietly keeping the old ones.
 */
export async function insertOnce<T extends Savable>(table: T, ...rows: (Tables[T]['Insert'] & { id: string })[]) {
  const { error } = await backend().from(table).insert(rows as never)
  if (!error) return
  const { data } = await backend().from(table as 'loans').select('*').eq('id', rows[0]!.id).maybeSingle()
  const saved = data as Record<string, unknown> | null
  if (!saved || Object.entries(rows[0]!).some(([column, value]) => saved[column] !== value)) throw new Error(error.message)
}

export async function linkFunding(loan_id: string, bank_loan_id: string, amount_paise: number) {
  const { error } = await backend().from('funding_links').insert({ loan_id, bank_loan_id, amount_paise })
  if (!error) return
  const { data } = await backend().from('funding_links').select('amount_paise').match({ loan_id, bank_loan_id }).maybeSingle()
  if (data?.amount_paise !== amount_paise) throw new Error(error.message)
}
