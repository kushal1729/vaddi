import type { Database } from '@/db.types'
import { Say } from '@/i18n/say'
import { backend, Failed } from './backend'
import type { Raw } from './book'
import { addWaiting, dropWaiting, listWaiting, setWaiting } from './device-store'

let sample = false
/** While a visitor looks around the sample book, nothing may reach the server. */
export const lockForSample = (on: boolean) => { sample = on }

/** New rows, with the columns every one of them has until it is saved. */
const blank = {
  borrowers: { phone: null, notes: null, place: null, language: null },
  photos: {},
  loans: { number: 0, compounding: 'none', notes: null, ends_on: null, pledged: null, guarantor: null, note_until: null, deleted_at: null },
  bank_loans: { kind: 'other', repayment: 'interest', first_due_on: null, ends_on: null, emi_months: null, emi_paise: null, notes: null, deleted_at: null },
  rate_changes: { loan_id: null, bank_loan_id: null },
  funding_links: {},
  ledger_entries: { loan_id: null, bank_loan_id: null, note: null, is_emi: false, mode: null, corrects_id: null },
  ledger_reversals: {},
  closings: { loan_id: null, bank_loan_id: null, note: null },
  follow_ups: { promised_on: null, note: null },
  documents: { loan_id: null, bank_loan_id: null, size_bytes: 0 },
} as const
const partOf = {
  borrowers: 'borrowers', photos: 'photos', loans: 'loans', bank_loans: 'bankLoans', rate_changes: 'rates', funding_links: 'links',
  ledger_entries: 'entries', ledger_reversals: 'reversals', closings: 'closings', follow_ups: 'followUps', documents: 'documents',
} as const satisfies Record<keyof typeof blank, keyof Raw>

type Tables = Database['public']['Tables']
type Table = keyof typeof blank
/** Rows to add. Their ids are made on this device, so sending one twice saves it once. */
export type Change = { [T in Table]: { table: T; rows: Tables[T]['Insert'][] } }[Table]
export type Waiting = Change & { key: number; owner: string; at: string; problem?: string }

type Row = Record<string, unknown>
const idOf = (table: Table, row: Row): Row =>
  table === 'funding_links' ? { loan_id: row.loan_id, bank_loan_id: row.bank_loan_id } : table === 'ledger_reversals' ? { entry_id: row.entry_id } : { id: row.id }

/** Sends one change. "later" means there was no clear answer, so it must be tried again. */
async function send({ table, rows }: Change): Promise<'saved' | 'later' | Error> {
  const unclear = (status: number) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500
  const { error, status } = await backend().from(table).insert(rows as never)
  if (!error) return 'saved'
  if (unclear(status)) return 'later'
  // An earlier try may have been stored without the answer reaching us. If the details differ, it is a new entry that lost its place, so it must not look saved.
  const first = rows[0] as Row
  const listOnly = table === 'documents' || table === 'photos' || table === 'ledger_reversals'
  const found = await backend().from(table as 'loans').select(listOnly ? 'owner_id' : '*').match(idOf(table, first)).maybeSingle()
  if (unclear(found.status)) return 'later'
  const saved = found.data as Row | null
  return saved && (listOnly || Object.entries(first).every(([column, value]) => saved[column] === value)) ? 'saved' : new Error(error.message)
}

export const waitingFor = async (owner: string) => (await listWaiting<Omit<Waiting, 'key'>>() as Waiting[]).filter((item) => item.owner === owner)

/** Sends what is waiting, oldest first, in one tab at a time. Stops at the first that cannot be sent yet, because later ones may build on it. */
export const sendWaiting = (owner: string) => navigator.locks.request('vaddi.send', async () => {
  for (const { key, ...item } of await waitingFor(owner)) {
    if (item.problem) continue
    const answer = await send(item)
    if (answer === 'later') return
    if (answer === 'saved') await dropWaiting(key)
    else await setWaiting(key, { ...item, problem: answer.message })
  }
})

const known: [RegExp, ConstructorParameters<typeof Say>[0]][] = [[/limit reached/, 'limitReached'], [/loan is closed/, 'loanClosed'], [/loan is deleted/, 'loanDeleted'], [/already changed/, 'entryChanged'], [/older than the start/, 'startTooLate'], [/linked to it/, 'linkedMore'],
  [/too far/, 'dateTooFar'], [/too large/, 'enterAmount'], [/in the future|out of range|before the loan/, 'dateWrong']]
/** Turns a refusal by the database into words the person can act on. */
export function explain(message: string) {
  const key = known.find(([pattern]) => pattern.test(message))?.[1]
  return key ? new Say(key) : new Error(message)
}

/** Saves new rows, in order. Without a connection they are kept on this device and sent later. */
export async function save(owner: string, changes: Change[]): Promise<'saved' | 'waiting'> {
  if (sample) throw new Say('sampleOnly')
  const keys: number[] = []
  try {
    for (const change of changes) keys.push(await addWaiting({ ...change, owner, at: new Date().toISOString() }))
  } catch {
    // This browser refuses to keep anything, so the server must answer now.
    for (const change of changes) {
      const answer = await send(change)
      if (answer === 'later') throw new Say('offline')
      if (answer !== 'saved') throw explain(answer.message)
    }
    return 'saved'
  }
  await sendWaiting(owner)
  const left = (await waitingFor(owner)).filter((item) => keys.includes(item.key))
  const refused = left.find((item) => item.problem)
  if (!refused) return left.length ? 'waiting' : 'saved'
  await Promise.all(left.map((item) => dropWaiting(item.key)))
  throw explain(refused.problem!)
}

/** For changes that need the server's answer now: edits and deletes. */
export async function sure<T>(request: PromiseLike<{ data: T; error: { message: string } | null; status: number }>): Promise<T> {
  if (sample) throw new Say('sampleOnly') // a request starts only when it is awaited
  const { data, error, status } = await request
  if (!error) return data
  if (status === 0) throw new Say('offline')
  const why = explain(error.message)
  throw why instanceof Say ? why : new Failed(error.message, status)
}

/** The book with new rows added in, so an entry shows at once. Rows the server has not confirmed are marked. */
export function withWaiting(raw: Raw, waiting: (Change & Partial<Waiting>)[], owner: string, confirmed = false): Raw {
  if (!waiting.length) return raw
  const book = { ...raw } as unknown as Record<string, Row[]>
  for (const { table, rows, at = new Date().toISOString() } of waiting) {
    const part = partOf[table]
    const key = (row: Row) => JSON.stringify(idOf(table, row))
    const known = new Set(book[part]!.map(key))
    book[part] = [...book[part]!, ...(rows as Row[]).filter((row) => !known.has(key(row))).map((row) => ({
      owner_id: owner, created_at: at, ...blank[table], ...row, content: undefined, ...(confirmed ? {} : { waiting: true }),
    }))]
    // A corrected payment takes the old one out, as the database does when it saves it.
    const old = new Set<unknown>(table === 'ledger_entries' ? (rows as Row[]).flatMap((row) => row.corrects_id ?? []) : [])
    if (old.size) {
      const gone = new Set(book.reversals!.map((row) => row.entry_id))
      book.reversals = [...book.reversals!, ...book.entries!.filter((row) => old.has(row.payment_id) && !gone.has(row.id)).map((row) => ({ entry_id: row.id, reason: 'corrected' }))]
    }
  }
  // Something may have been deleted on another device since. What is left without its loan or person is dropped here, and the server refuses it later.
  const ids = (part: string) => new Set(book[part]!.map((row) => row.id))
  const people = ids('borrowers')
  book.loans = book.loans!.filter((loan) => people.has(loan.borrower_id))
  const loans = ids('loans'), banks = ids('bankLoans')
  book.links = book.links!.filter((link) => loans.has(link.loan_id) && banks.has(link.bank_loan_id))
  book.entries!.sort((a, b) => String(a.paid_on).localeCompare(String(b.paid_on)) || String(a.created_at).localeCompare(String(b.created_at)))
  return book as unknown as Raw
}
