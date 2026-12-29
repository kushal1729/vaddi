import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { LoanTerms, Payment } from '@vaddi/engine'
import type { Database } from '@/db.types'

let client: ReturnType<typeof createClient<Database>> | undefined
/** Browser only: call it from an effect or an event handler. */
export function backend() {
  client ??= createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!)
  return client
}

type Result<T> = { data: T | null; error: { message: string } | null }

/** Reads every row: the API returns at most 1,000 at a time, and a short ledger would give wrong totals. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<Result<T[]>>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999)
    if (error) throw new Error(error.message)
    rows.push(...data!)
    if (data!.length < 1000) return rows
  }
}

type Tables = Database['public']['Tables']
/** Saves a row whose id was made in the browser, so pressing the button again after a lost reply cannot save it twice. */
export async function insertOnce<T extends 'borrowers' | 'loans' | 'ledger_entries'>(table: T, row: Tables[T]['Insert'] & { id: string }) {
  const { error } = await backend().from(table).insert(row as never)
  if (!error) return
  const { data } = await backend().from(table as 'loans').select('id').eq('id', row.id).maybeSingle()
  if (!data) throw new Error(error.message)
}

export const toTerms = (loan: { principal_paise: number; annual_bps: number; start_date: string; compounding: string }): LoanTerms => ({
  principal: loan.principal_paise,
  annualBps: loan.annual_bps,
  startDate: loan.start_date,
  compounding: loan.compounding as LoanTerms['compounding'],
})
export const toPayment = (e: { kind: string | null; amount_paise: number | null; paid_on: string | null }): Payment => ({
  kind: e.kind as Payment['kind'],
  amount: e.amount_paise!,
  date: e.paid_on!,
})
