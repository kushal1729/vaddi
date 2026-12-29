import {
  addMonths, emiDues, interestDues, loanStatus, monthlyInterest, rateOn,
  type Dues, type LoanTerms, type Payment,
} from '@vaddi/engine'
import type { Database } from '@/db.types'

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type Entry = Row<'ledger_entries'>
export type Doc = Pick<Row<'documents'>, 'id' | 'loan_id' | 'bank_loan_id' | 'kind' | 'file_name' | 'mime_type' | 'size_bytes' | 'created_at'>
export type Raw = {
  borrowers: Row<'borrowers'>[]
  loans: Row<'loans'>[]
  bankLoans: Row<'bank_loans'>[]
  rates: Row<'bank_rate_changes'>[]
  links: Row<'funding_links'>[]
  entries: Entry[]
  reversals: Pick<Row<'ledger_reversals'>, 'entry_id' | 'reason'>[]
  documents: Doc[]
}

/** One line of the ledger. A payment that covers interest and principal is two entries but one line. */
export type LedgerLine = {
  id: string
  date: string
  interest: number
  principal: number
  isEmi: boolean
  note: string | null
  reversed?: string
  entryIds: string[]
}
export type DueItem = {
  id: string
  side: 'lent' | 'owe'
  name: string
  what: 'whatVaddi' | 'whatInterest' | 'whatEmi' | 'whatPrincipal' | 'whatFull'
  date: string
  amount: number
}

const later = (a: string, b: string) => (a > b ? a : b)
const toPayment = (e: Entry): Payment => ({ kind: e.kind as Payment['kind'], amount: e.amount_paise, date: e.paid_on })
const noDues: Dues = { overdue: 0, since: null, next: null }

function ledgerLines(entries: Entry[], reasons: Map<string, string>): LedgerLine[] {
  const lines = new Map<string, LedgerLine>()
  for (const e of entries) {
    const line = lines.get(e.payment_id) ?? { id: e.payment_id, date: e.paid_on, interest: 0, principal: 0, isEmi: e.is_emi, note: e.note, reversed: reasons.get(e.id), entryIds: [] }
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
  const people = new Map(raw.borrowers.map((b) => [b.id, b]))
  const common = (id: string) => {
    const entries = entriesOf.get(id) ?? []
    return { active: entries.filter((e) => !reasons.has(e.id)), lines: ledgerLines(entries, reasons), documents: docsOf.get(id) ?? [] }
  }

  const lent = raw.loans.map((loan) => {
    const { active, lines, documents } = common(loan.id)
    const payments = active.map(toPayment)
    const terms: LoanTerms = { principal: loan.principal_paise, annualBps: loan.annual_bps, startDate: loan.start_date, compounding: loan.compounding as LoanTerms['compounding'] }
    const asOf = later(today, loan.start_date)
    const status = loanStatus(terms, payments, asOf)
    const repaid = active.reduce((sum, e) => sum + (e.kind === 'principal' ? e.amount_paise : 0), 0)
    return {
      ...loan, borrower: people.get(loan.borrower_id)!, terms, payments, status, lines, documents,
      dues: interestDues(terms, payments, asOf),
      monthly: monthlyInterest(Math.max(status.principalDue, 0), loan.annual_bps),
      stillOut: Math.max(loan.principal_paise - repaid, 0), // what the borrower still holds of the money first given
      settled: status.principalDue <= 0 && status.interestDue <= 0,
    }
  })

  const lentById = new Map(lent.map((l) => [l.id, l]))
  const links = raw.links.map((link) => ({ ...link, inUse: Math.min(link.amount_paise, lentById.get(link.loan_id)!.stillOut) }))

  const bank = raw.bankLoans.map((loan) => {
    const { active, lines, documents } = common(loan.id)
    const payments = active.map(toPayment)
    const changes = raw.rates.filter((r) => r.bank_loan_id === loan.id)
    const terms: LoanTerms = {
      principal: loan.principal_paise, annualBps: loan.annual_bps, startDate: loan.start_date, compounding: 'none',
      rateChanges: changes.map((r) => ({ date: r.changed_on, annualBps: r.annual_bps })),
    }
    const asOf = later(today, loan.start_date)
    const status = loanStatus(terms, payments, asOf)
    const owed = status.principalDue + Math.max(status.interestDue, 0)
    const settled = status.principalDue <= 0 && status.interestDue <= 0
    const rate = rateOn(terms, asOf)
    const charged = monthlyInterest(Math.max(status.principalDue, 0), rate)
    const emiPaid = active.reduce((sum, e) => sum + (e.is_emi ? e.amount_paise : 0), 0)
    const dues =
      settled || loan.repayment === 'bullet' ? noDues
      : loan.repayment === 'emi' ? emiDues({ emi: loan.emi_paise!, months: loan.emi_months!, firstDue: loan.first_due_on! }, emiPaid, owed, asOf)
      : interestDues(terms, payments, asOf, loan.first_due_on!)
    const atEnd = loanStatus(terms, payments, later(loan.ends_on ?? asOf, asOf))
    const uses = links.filter((link) => link.bank_loan_id === loan.id)
    return {
      ...loan, terms, payments, status, lines, documents, settled, changes, rate, charged, dues, uses,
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
      .filter((link) => link.loan_id === loan.id)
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
  for (const l of lentWithSources) if (!l.settled) add({ id: l.id, side: 'lent', name: l.borrower.name, what: 'whatVaddi' }, l.dues)
  for (const b of bank) {
    const base = { id: b.id, side: 'owe', name: b.bank_name } as const
    add({ ...base, what: b.repayment === 'emi' ? 'whatEmi' : 'whatInterest' }, b.dues)
    if (b.final && b.final.date <= addMonths(today, 2)) items.push({ ...base, what: b.repayment === 'bullet' ? 'whatFull' : 'whatPrincipal', ...b.final })
  }
  items.sort((a, b) => a.date.localeCompare(b.date))

  const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0)
  return {
    today, borrowers: raw.borrowers, lent: lentWithSources, bank, items,
    totals: {
      lentPrincipal: sum(lent, (l) => Math.max(l.status.principalDue, 0)),
      lentInterest: sum(lent, (l) => Math.max(l.status.interestDue, 0)),
      owedPrincipal: sum(bank, (b) => Math.max(b.status.principalDue, 0)),
      owedInterest: sum(bank, (b) => Math.max(b.status.interestDue, 0)),
      comesIn: sum(lent, (l) => l.monthly),
      goesOut: sum(bank, (b) => b.monthly),
      charged: sum(bank, (b) => b.charged),
    },
  }
}
export type Book = ReturnType<typeof buildBook>
export type LentLoan = Book['lent'][number]
export type BankLoan = Book['bank'][number]
