import {
  addMonths, emiDues, interestDues, loanStatus, monthlyInterest, principalOn, rateOn, settlement,
  type BrokenMonth, type Dues, type LoanTerms, type Payment,
} from '@vaddi/engine'
import { dueHistory, repaymentScore, type LoanRecord, type RepaymentScore } from '@vaddi/engine/score'
import type { Database } from '@/db.types'
import { showName } from './names'
import { setPlace, today as todayThere } from './place'

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
type Unsent = { waiting?: true } // made on this device and not sent yet
export type Entry = Row<'ledger_entries'> & Unsent
export type Doc = Pick<Row<'documents'>, 'id' | 'loan_id' | 'bank_loan_id' | 'kind' | 'file_name' | 'mime_type' | 'size_bytes' | 'created_at'>
/** A loan deleted in the last 30 days. Nothing of it is in the book until it is brought back. */
export type DeletedLoan = { id: string; side: 'lent' | 'owe'; name: string; number: number | null; principal_paise: number; start_date: string; deleted_at: string }
export type Raw = {
  borrowers: Row<'borrowers'>[]
  photos: Pick<Row<'photos'>, 'id' | 'borrower_id'>[]
  loans: (Row<'loans'> & Unsent)[]
  bankLoans: (Row<'bank_loans'> & Unsent)[]
  rates: Row<'rate_changes'>[]
  links: Row<'funding_links'>[]
  entries: Entry[]
  reversals: Pick<Row<'ledger_reversals'>, 'entry_id' | 'reason'>[]
  closings: Row<'closings'>[]
  followUps: Row<'follow_ups'>[]
  documents: Doc[]
  lender: Row<'lender_profiles'> | null
  agreed: { terms?: string; ai?: string } // the version agreed to; missing when it was not, or was taken back
  // These two are missing from a copy kept on a device before they existed.
  deleted?: DeletedLoan[]
  account?: { phone: string | null; admin: number | null } // what one signs in with besides the email; for an admin, how much is waiting for one
}

/** One line of the ledger. A payment that covers interest and principal is two entries but one line. */
export type LedgerLine = {
  id: string
  date: string
  interest: number
  principal: number
  isEmi: boolean
  note: string | null
  mode: string | null
  reversed?: string
  waiting?: true
  entryIds: string[]
}
export type DueItem = {
  id: string
  side: 'lent' | 'owe'
  name: string
  photo?: string
  number?: number // which loan, when it is one you gave
  what: 'whatVaddi' | 'whatInterest' | 'whatEmi' | 'whatPrincipal' | 'whatPrincipalBack' | 'whatFull'
  date: string
  amount: number
}

/** One event in the history, on either side of the book. */
export type HistoryItem = {
  id: string
  side: 'lent' | 'owe'
  loanId: string
  name: string
  number?: number // which loan, when it is one you gave
  what: 'loan' | 'interest' | 'principal' | 'both' | 'emi' | 'closed' | 'lost'
  date: string
  amount: number
  cashIn: boolean | null // true: money came to you. null: none moved, only what was still owed was let go
  note: string | null
  mode?: string | null
  waiting?: true
  reversed?: string
}
export type MonthPoint = { month: string; collected: number; paid: number; lent: number; owed: number }

export const lineKind = (line: LedgerLine) => (line.isEmi ? 'emi' : !line.principal ? 'interest' : !line.interest ? 'principal' : 'both')
const lineTotal = (line: LedgerLine) => line.interest + line.principal
const lastDay = (month: string) => new Date(Date.parse(addMonths(`${month}-01`, 1)) - 86_400_000).toISOString().slice(0, 10)

const later = (a: string, b: string) => (a > b ? a : b)
const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
const toPayment = (e: Entry): Payment => ({ kind: e.kind as Payment['kind'], amount: e.amount_paise, date: e.paid_on })
const noDues: Dues = { overdue: 0, since: null, next: null }

const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0)

function ledgerLines(entries: Entry[], reasons: Map<string, string>): LedgerLine[] {
  const lines = new Map<string, LedgerLine>()
  for (const e of entries) {
    const line = lines.get(e.payment_id) ?? { id: e.payment_id, date: e.paid_on, interest: 0, principal: 0, isEmi: e.is_emi, note: e.note, mode: e.mode, waiting: e.waiting, reversed: reasons.get(e.id), entryIds: [] }
    line[e.kind as Payment['kind']] += e.amount_paise
    line.entryIds.push(e.id)
    lines.set(e.payment_id, line)
  }
  return [...lines.values()]
}

/** Turns stored rows into everything the screens show for one day. Entries must arrive oldest first. */
export function buildBook(raw: Raw, today: string) {
  const reasons = new Map(raw.reversals.map((r) => [r.entry_id, r.reason]))
  const entriesOf = Map.groupBy(raw.entries, (e) => (e.loan_id ?? e.bank_loan_id)!)
  const docsOf = Map.groupBy(raw.documents, (d) => (d.loan_id ?? d.bank_loan_id)!)
  const photoOf = new Map(raw.photos.map((p) => [p.borrower_id, p.id]))
  const closingOf = new Map(raw.closings.map((c) => [(c.loan_id ?? c.bank_loan_id)!, c]))
  const followUpsOf = Map.groupBy(raw.followUps, (f) => f.loan_id)
  const common = (id: string) => {
    const entries = entriesOf.get(id) ?? []
    return { active: entries.filter((e) => !reasons.has(e.id)), lines: ledgerLines(entries, reasons), documents: docsOf.get(id) ?? [] }
  }

  const changesOf = Map.groupBy(raw.rates, (r) => (r.loan_id ?? r.bank_loan_id)!)
  const rateChanges = (id: string) => (changesOf.get(id) ?? []).map((r) => ({ date: r.changed_on, annualBps: r.annual_bps }))
  /** The last day that counts: today, or the day the loan was closed. */
  const lastDayOf = (loan: { id: string; start_date: string }) => {
    const closed = closingOf.get(loan.id)?.closed_on
    return later(closed && closed < today ? closed : today, loan.start_date)
  }

  /** A loan whose figures cannot be worked out is left out and named. One bad row must never keep its owner out of the whole book. */
  const leftOut: { id: string; name: string }[] = []
  const each = <L extends { id: string; start_date: string; ends_on: string | null }, T>(loans: L[], name: (loan: L) => string, open: (loan: L) => T) => loans.flatMap((loan) => {
    try {
      const dates = loan as { first_due_on?: string | null; note_until?: string | null } & L
      if ([loan.start_date, loan.ends_on, dates.first_due_on, dates.note_until].some((date) => date && !/^\d{4}-\d\d-\d\d$/.test(date))) throw new RangeError('a date is out of reach')
      return [open(loan)]
    } catch (e) {
      console.error(e)
      leftOut.push({ id: loan.id, name: name(loan) })
      return []
    }
  })
  const nameOf = new Map(raw.borrowers.map((b) => [b.id, showName(b.name)]))

  const given = each(raw.loans, (loan) => nameOf.get(loan.borrower_id) ?? '', (loan) => {
    const { active, lines, documents } = common(loan.id)
    const closing = closingOf.get(loan.id)
    const payments = active.map(toPayment)
    const terms: LoanTerms = { principal: loan.principal_paise, annualBps: loan.annual_bps, startDate: loan.start_date, compounding: loan.compounding as LoanTerms['compounding'], rateChanges: rateChanges(loan.id) }
    const asOf = lastDayOf(loan)
    const rate = rateOn(terms, asOf)
    const status = loanStatus(terms, payments, asOf)
    const settled = Boolean(closing) || (status.principalDue <= 0 && status.interestDue <= 0)
    const record: LoanRecord = { terms, payments, endsOn: loan.ends_on, closed: closing && { on: closing.closed_on, lost: closing.reason === 'written_off' } }
    const repaid = active.reduce((sum, e) => sum + (e.kind === 'principal' ? e.amount_paise : 0), 0)
    const left = closing && settlement(terms, payments, asOf, (raw.lender?.broken_month ?? 'days') as BrokenMonth) // as the closing form counted it
    return {
      ...loan, terms, payments, status, lines, documents, closing, record, settled, rate, changes: changesOf.get(loan.id) ?? [],
      followUps: followUpsOf.get(loan.id) ?? [],
      dues: settled ? noDues : interestDues(terms, payments, asOf),
      monthly: settled ? 0 : monthlyInterest(Math.max(status.principalDue, 0), rate),
      principalOut: settled ? 0 : Math.max(status.principalDue, 0),
      vaddiOut: settled ? 0 : Math.max(status.interestDue, 0),
      letGo: left ? left.principal + left.interest : 0,
      final: loan.ends_on && !settled && status.principalDue > 0 ? { date: loan.ends_on, amount: status.principalDue } : null,
      stillOut: Math.max(loan.principal_paise - repaid, 0), // what the borrower still holds of the money first given
    }
  })

  // A person is an id. Two people with one name stay two people, and each of their loans stays its own record.
  const loansOf = Map.groupBy(given, (l) => l.borrower_id)
  const people = raw.borrowers.map((b) => {
    const loans = loansOf.get(b.id) ?? []
    let score: RepaymentScore | undefined
    return {
      ...b, name: showName(b.name), photo: photoOf.get(b.id),
      loanCount: loans.length, running: loans.filter((l) => !l.settled).length,
      /** Worked out when a page shows it, because in a large book it is most of the work. */
      get score() { return (score ??= repaymentScore(loans.map((l) => l.record), today)) },
      principalOut: sum(loans, (l) => l.principalOut), vaddiOut: sum(loans, (l) => l.vaddiOut), monthly: sum(loans, (l) => l.monthly),
      lentSoFar: sum(loans, (l) => l.principal_paise), vaddiSoFar: sum(loans, (l) => l.status.interestCollected),
      overdue: sum(loans, (l) => l.dues.overdue),
    }
  })
  const personOf = new Map(people.map((p) => [p.id, p]))
  const lent = given.map((loan) => ({ ...loan, borrower: personOf.get(loan.borrower_id)! }))

  const lentById = new Map(lent.map((l) => [l.id, l]))
  const links = raw.links.filter((link) => lentById.has(link.loan_id)).map((link) => ({ ...link, inUse: Math.min(link.amount_paise, lentById.get(link.loan_id)!.stillOut) }))

  const bank = each(raw.bankLoans, (loan) => loan.bank_name, (loan) => {
    const { active, lines, documents } = common(loan.id)
    const payments = active.map(toPayment)
    const changes = changesOf.get(loan.id) ?? []
    const terms: LoanTerms = { principal: loan.principal_paise, annualBps: loan.annual_bps, startDate: loan.start_date, compounding: 'none', rateChanges: rateChanges(loan.id) }
    const asOf = lastDayOf(loan)
    const closing = closingOf.get(loan.id)
    const status = loanStatus(terms, payments, asOf)
    const owed = status.principalDue + Math.max(status.interestDue, 0)
    const settled = Boolean(closing) || (status.principalDue <= 0 && status.interestDue <= 0)
    const rate = rateOn(terms, asOf)
    const charged = settled ? 0 : monthlyInterest(Math.max(status.principalDue, 0), rate)
    const emiPaid = active.reduce((sum, e) => sum + (e.is_emi ? e.amount_paise : 0), 0)
    const dues =
      settled || loan.repayment === 'bullet' ? noDues
      : loan.repayment === 'emi' ? emiDues({ emi: loan.emi_paise!, months: loan.emi_months!, firstDue: loan.first_due_on! }, emiPaid, owed, asOf)
      : interestDues(terms, payments, asOf, loan.first_due_on!)
    const atEnd = loanStatus(terms, payments, later(loan.ends_on ?? asOf, asOf))
    const uses = links.filter((link) => link.bank_loan_id === loan.id)
    return {
      ...loan, terms, payments, status, lines, documents, closing, settled, changes, rate, charged, dues, uses,
      principalOut: settled ? 0 : Math.max(status.principalDue, 0),
      interestOut: settled ? 0 : Math.max(status.interestDue, 0),
      letGo: closing ? Math.max(status.principalDue, 0) + Math.max(status.interestDue, 0) : 0,
      emisPaid: loan.emi_paise ? Math.floor(emiPaid / loan.emi_paise) : 0,
      monthly: settled ? 0 : loan.repayment === 'emi' ? (dues.next || dues.overdue ? loan.emi_paise! : 0) : loan.repayment === 'interest' ? charged : 0,
      final: loan.ends_on && !settled
        ? { date: loan.ends_on, amount: loan.repayment === 'bullet' ? atEnd.principalDue + atEnd.interestDue : status.principalDue }
        : null,
      free: loan.principal_paise - uses.reduce((sum, link) => sum + link.inUse, 0),
    }
  })

  const bankById = new Map(bank.map((b) => [b.id, b]))
  const lentWithSources = lent.map((loan) => {
    const sources = links
      .filter((link) => link.loan_id === loan.id && bankById.has(link.bank_loan_id))
      .map((link) => ({ ...link, bank: bankById.get(link.bank_loan_id)!, cost: monthlyInterest(link.inUse, bankById.get(link.bank_loan_id)!.rate) }))
    return { ...loan, sources, keeps: loan.monthly - sources.reduce((sum, s) => sum + s.cost, 0) }
  })

  // What needs doing: anything late, whatever falls due in the next month, and bank loans ending within two.
  const items: DueItem[] = []
  const soon = addMonths(today, 1)
  const add = (base: Omit<DueItem, 'date' | 'amount'>, dues: Dues) => {
    if (dues.overdue > 0) items.push({ ...base, date: dues.since!, amount: dues.overdue })
    else if (dues.next && dues.next.date <= soon) items.push({ ...base, ...dues.next })
  }
  for (const l of lentWithSources) {
    const base = { id: l.id, side: 'lent', name: l.borrower.name, photo: l.borrower.photo, number: l.number } as const
    add({ ...base, what: 'whatVaddi' }, l.dues)
    if (l.final && l.final.date <= soon) items.push({ ...base, what: 'whatPrincipalBack', ...l.final })
  }
  for (const b of bank) {
    const base = { id: b.id, side: 'owe', name: b.bank_name } as const
    add({ ...base, what: b.repayment === 'emi' ? 'whatEmi' : 'whatInterest' }, b.dues)
    if (b.final && b.final.date <= addMonths(today, 2)) items.push({ ...base, what: b.repayment === 'bullet' ? 'whatFull' : 'whatPrincipal', ...b.final })
  }
  items.sort(byDate)

  type Kept = Pick<(typeof lent)[number], 'id' | 'start_date' | 'principal_paise' | 'notes' | 'lines' | 'closing' | 'letGo' | 'waiting'> & { number?: number }
  const events = (side: HistoryItem['side'], loan: Kept, name: string): HistoryItem[] => {
    const base = { side, loanId: loan.id, name, number: loan.number }
    return [
      { ...base, id: loan.id, what: 'loan', date: loan.start_date, amount: loan.principal_paise, cashIn: side === 'owe', note: loan.notes, waiting: loan.waiting },
      ...loan.lines.map((line) => ({ ...base, id: line.id, what: lineKind(line), date: line.date, amount: lineTotal(line), cashIn: side === 'lent', note: line.note, mode: line.mode, reversed: line.reversed, waiting: line.waiting }) as const),
      ...(loan.closing ? [{ ...base, id: loan.closing.id, what: loan.closing.reason === 'written_off' ? 'lost' : 'closed', date: loan.closing.closed_on, amount: loan.letGo, cashIn: null, note: loan.closing.note } as const] : []),
    ]
  }
  const history = [...lent.flatMap((l) => events('lent', l, l.borrower.name)), ...bank.flatMap((b) => events('owe', b, b.bank_name))]
    .sort(byDate)
    .reverse() // newest first; on one day, a loan comes before its payments

  // Up to a year of months, and at least six so a new book still shows a trend.
  const thisMonth = today.slice(0, 7)
  const monthsBack = (n: number) => addMonths(`${thisMonth}-01`, -n).slice(0, 7)
  const firstMonth = history.at(-1)?.date.slice(0, 7) ?? thisMonth
  const interestIn = (loans: { payments: Payment[] }[]) => {
    const byMonth = new Map<string, number>()
    for (const { payments } of loans) for (const p of payments) if (p.kind === 'interest') byMonth.set(p.date.slice(0, 7), (byMonth.get(p.date.slice(0, 7)) ?? 0) + p.amount)
    return byMonth
  }
  const collectedIn = interestIn(lent), paidIn = interestIn(bank)
  const months: MonthPoint[] = []
  for (let n = 11; n >= 0; n--) {
    const month = monthsBack(n)
    if (n > 5 && month < firstMonth) continue
    const asOf = month === thisMonth ? today : lastDay(month)
    const outstanding = (loans: { terms: LoanTerms; payments: Payment[]; closing?: { closed_on: string } }[]) => sum(loans, (l) => (l.terms.startDate > asOf || (l.closing && l.closing.closed_on <= asOf) ? 0 : Math.max(principalOn(l.terms, l.payments, asOf), 0)))
    months.push({ month, collected: collectedIn.get(month) ?? 0, paid: paidIn.get(month) ?? 0, lent: outstanding(lent), owed: outstanding(bank) })
  }

  // This month's progress: what has been collected and paid, against that plus what is still due by its last day.
  const monthEnd = lastDay(thisMonth)
  const stillDue = (dues: Dues) => dues.overdue + (dues.next && dues.next.date <= monthEnd ? dues.next.amount : 0)
  const doneIn = (lines: LedgerLine[], counts: (line: LedgerLine) => number) => sum(lines, (line) => (line.reversed === undefined && line.date.startsWith(thisMonth) ? counts(line) : 0))
  const collected = sum(lent, (l) => doneIn(l.lines, (line) => line.interest))
  const paid = sum(bank, (b) => doneIn(b.lines, b.repayment === 'emi' ? (line) => (line.isEmi ? lineTotal(line) : 0) : lineTotal))
  const progress = {
    collected, toCollect: collected + sum(lent, (l) => stillDue(l.dues)),
    paid, toPay: paid + sum(bank, (b) => stillDue(b.dues) + (b.final && b.final.date <= monthEnd ? b.final.amount : 0)),
  }

  return {
    today, people, lent: lentWithSources, bank, leftOut, items, history, months, progress, lender: raw.lender, agreed: raw.agreed, ownPhoto: photoOf.get(null),
    deleted: (raw.deleted ?? []).map((loan) => ({ ...loan, name: loan.side === 'lent' ? showName(loan.name) : loan.name })),
    account: raw.account ?? { phone: null, admin: null },
    totals: {
      lentPrincipal: sum(lent, (l) => l.principalOut),
      lentInterest: sum(lent, (l) => l.vaddiOut),
      owedPrincipal: sum(bank, (b) => b.principalOut),
      owedInterest: sum(bank, (b) => b.interestOut),
      comesIn: sum(lent, (l) => l.monthly),
      goesOut: sum(bank, (b) => b.monthly),
      charged: sum(bank, (b) => b.charged),
    },
  }
}
export type Book = ReturnType<typeof buildBook>
/** For the server: the book as it stands today where its lender is. */
export function openBook(raw: Raw) {
  setPlace(raw.lender)
  return buildBook(raw, todayThere())
}
export type LentLoan = Book['lent'][number]
export type BankLoan = Book['bank'][number]
export type Person = Book['people'][number]
/** The months of vaddi on one loan: paid on time, late, or not yet. */
export const duesOf = (loan: LentLoan, today: string) => dueHistory(loan.record, today)
