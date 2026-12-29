import { addMonths, emiSchedule, loanStatus, monthlyInterest, vaddiToAnnualBps } from '@vaddi/engine'
import { lookAhead, vaddiRate } from './ahead'
import type { BankLoan, Book, LedgerLine, LentLoan } from './book'
import { calculate } from './calculator'
import { formatPaise } from './money'
import { setPlace } from './place'

/**
 * What an AI may do with the book: read it, and have the engine work things out. Nothing here can change it.
 * The app's own assistant and AI apps connected from outside (/mcp) use the same list.
 */
type Param = { type: 'number' | 'string' | 'boolean'; description: string; enum?: string[]; minimum?: number; maximum?: number }
type Args = Record<string, number | string | boolean | undefined>
type Tool = { name: string; title: string; description: string; params: Record<string, Param>; required?: string[]; run: (book: Book, args: Args) => unknown }

const amount = (description: string): Param => ({ type: 'number', description: `${description}, in rupees`, minimum: 0, maximum: 1e10 })
const vaddi = (description: string): Param => ({ type: 'number', description: `${description}: rupees a month per ₹100, like 2 or 1.5`, minimum: 0, maximum: 20 })
const percent = (description: string): Param => ({ type: 'number', description: `${description}, percent a year`, minimum: 0, maximum: 100 })
const months = (description: string): Param => ({ type: 'number', description, minimum: 1, maximum: 600 })
const date = (description: string): Param => ({ type: 'string', description: `${description}, YYYY-MM-DD` })

const hundredths = (value: unknown) => (value === undefined ? undefined : Math.round(Number(value) * 100)) // rupees to paise, or percent to basis points
const vaddiText = (paise: number | null) => (paise === null ? null : `${formatPaise(paise)} per ₹100 a month (${(paise * 12) / 100}% a year)`)
const signed = (paise: number) => (paise < 0 ? `-${formatPaise(-paise)}` : formatPaise(paise))
const isDate = (text: string) => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text)

export function summary(book: Book) {
  setPlace(book.lender) // another person's request may have run since
  const { totals: t, progress: p } = book
  return {
    today: book.today,
    lent_out: { loans: book.lent.filter((l) => !l.settled).length, principal: formatPaise(t.lentPrincipal), vaddi_not_yet_collected: formatPaise(t.lentInterest), vaddi_each_month: formatPaise(t.comesIn), average_vaddi: vaddiText(vaddiRate(t.comesIn, t.lentPrincipal)) },
    owed_to_banks: { loans: book.bank.filter((b) => !b.settled).length, principal: formatPaise(t.owedPrincipal), interest_not_yet_paid: formatPaise(t.owedInterest), interest_each_month: formatPaise(t.charged), average_rate: vaddiText(vaddiRate(t.charged, t.owedPrincipal)), payments_each_month: formatPaise(t.goesOut) },
    interest_difference_each_month: signed(t.comesIn - t.charged),
    lent_minus_owed_today: signed(t.lentPrincipal + t.lentInterest - t.owedPrincipal - t.owedInterest),
    this_month: { collected: formatPaise(p.collected), of: formatPaise(p.toCollect), paid_to_banks: formatPaise(p.paid), of_bank_dues: formatPaise(p.toPay) },
    late_borrowers: book.lent.filter((l) => !l.settled && l.dues.overdue > 0).length,
  }
}

const late = (loan: LentLoan | BankLoan) => (loan.dues.overdue > 0 ? { late: formatPaise(loan.dues.overdue), late_since: loan.dues.since } : {})
const next = (loan: LentLoan | BankLoan) => (loan.dues.next ? { next_due: loan.dues.next.date, next_amount: formatPaise(loan.dues.next.amount) } : {})
const passbook = (lines: LedgerLine[]) => lines.filter((line) => line.reversed === undefined).slice(-12).map((line) => ({ date: line.date, interest: formatPaise(line.interest), principal: formatPaise(line.principal) }))
const lentRow = (l: LentLoan) => ({ name: l.borrower.name, principal_left: formatPaise(l.status.principalDue), vaddi: formatPaise(l.annual_bps / 12), vaddi_each_month: formatPaise(l.monthly), vaddi_not_yet_collected: formatPaise(Math.max(l.status.interestDue, 0)), given_on: l.start_date, ...late(l), ...next(l) })
const bankRow = (b: BankLoan) => ({ name: b.bank_name, kind: b.kind, principal_left: formatPaise(b.status.principalDue), rate: `${b.rate / 100}% a year`, interest_each_month: formatPaise(b.charged), repaid_by: b.repayment === 'emi' ? `EMI ${formatPaise(b.emi_paise!)}, ${b.emisPaid} of ${b.emi_months} paid` : b.repayment === 'interest' ? 'interest monthly, principal at the end' : 'everything at the end', taken_on: b.start_date, ...(b.final ? { ends_on: b.final.date, due_at_end: formatPaise(b.final.amount) } : {}), ...late(b), ...next(b) })

export const tools: Tool[] = [
  {
    name: 'book_summary', title: 'Summary of the book', params: {},
    description: 'Totals today: money lent out, money owed to banks, interest each month on both sides, the difference kept, and this month’s collections. Start here.',
    run: (book) => summary(book),
  },
  {
    name: 'find_loans', title: 'Loans and borrowers',
    description: 'Lists loans with principal, rate, what is late and what is due next. Use late_only for who has not paid. Give a name to also get recent payments.',
    params: {
      side: { type: 'string', enum: ['lent', 'borrowed'], description: 'lent = money given to borrowers; borrowed = bank loans' },
      late_only: { type: 'boolean', description: 'Only loans with a payment overdue' },
      name: { type: 'string', description: 'Part of a borrower’s or bank’s name' },
    },
    required: ['side'],
    run: (book, { side, late_only, name }) => {
      const wanted = String(name ?? '').toLowerCase()
      const pick = <T extends LentLoan | BankLoan>(loans: T[], nameOf: (loan: T) => string, row: (loan: T) => object) => {
        const found = loans.filter((l) => !(l.settled && !wanted) && !(late_only && l.dues.overdue <= 0) && nameOf(l).toLowerCase().includes(wanted))
        found.sort((a, b) => b.dues.overdue - a.dues.overdue || b.status.principalDue - a.status.principalDue)
        const loansShown = found.slice(0, 30).map((l) => ({ ...row(l), ...(wanted && found.length <= 3 ? { payments: passbook(l.lines) } : {}) }))
        return { count: found.length, total_late: formatPaise(found.reduce((sum, l) => sum + l.dues.overdue, 0)), loans: loansShown, ...(found.length > 30 ? { note: 'Only the first 30 are listed. Ask by name for others.' } : {}) }
      }
      return side === 'lent' ? pick(book.lent, (l) => l.borrower.name, lentRow) : pick(book.bank, (b) => b.bank_name, bankRow)
    },
  },
  {
    name: 'past_payments', title: 'Payments in a period',
    description: 'Adds up vaddi and principal received from borrowers, and interest and principal paid to banks, between two dates.',
    params: { from: date('First day'), to: date('Last day; today if left out') },
    required: ['from'],
    run: (book, args) => {
      const from = String(args.from), to = String(args.to ?? book.today)
      if (!isDate(from) || !isDate(to)) throw new Error('Dates must be YYYY-MM-DD')
      const total = (loans: { lines: LedgerLine[] }[], part: 'interest' | 'principal') =>
        loans.flatMap((l) => l.lines).reduce((sum, line) => sum + (line.reversed === undefined && line.date >= from && line.date <= to ? line[part] : 0), 0)
      const vaddiIn = total(book.lent, 'interest'), interestOut = total(book.bank, 'interest')
      return { from, to, vaddi_received: formatPaise(vaddiIn), principal_received: formatPaise(total(book.lent, 'principal')), interest_paid_to_banks: formatPaise(interestOut), principal_paid_to_banks: formatPaise(total(book.bank, 'principal')), interest_kept: signed(vaddiIn - interestOut) }
    },
  },
  {
    name: 'look_ahead', title: 'Months ahead',
    description: 'Projects the book month by month. Answers: in how many months the interest difference brings me to zero (what I lent plus what I kept covers all I owe); what vaddi covers the bank interest; what vaddi gets me to zero in a given time; what if I lend or borrow more, or change the vaddi.',
    params: {
      months: months('How far to look; 12 if left out'),
      cash_in_hand: amount('Money already kept aside'),
      lend_more: amount('Extra money to lend'), lend_more_vaddi: vaddi('Vaddi on the extra money'),
      borrow_more: amount('Extra bank loan, interest paid monthly'), borrow_more_rate: percent('Rate of the extra bank loan'),
      vaddi_on_everything: vaddi('Try this vaddi on all money lent'),
      collected_percent: { type: 'number', description: 'Share of the vaddi that really comes in; 100 if left out', minimum: 0, maximum: 100 },
      repay_bank_early: { type: 'boolean', description: 'Use the money kept each month to repay the costliest bank loan' },
    },
    run: (book, a) => {
      if (a.lend_more && a.lend_more_vaddi === undefined) throw new Error('Give lend_more_vaddi with lend_more')
      if (a.borrow_more && a.borrow_more_rate === undefined) throw new Error('Give borrow_more_rate with borrow_more')
      const span = Math.round(Number(a.months ?? 12))
      const r = lookAhead(book, span, {
        cash: hundredths(a.cash_in_hand), lendMore: hundredths(a.lend_more), lendVaddi: hundredths(a.lend_more_vaddi),
        borrowMore: hundredths(a.borrow_more), borrowBps: hundredths(a.borrow_more_rate), allVaddi: hundredths(a.vaddi_on_everything),
      }, { collected: a.collected_percent === undefined ? undefined : Math.round(Number(a.collected_percent)), repay: Boolean(a.repay_bank_early) })
      const step = Math.max(Math.ceil(span / 6), 1)
      return {
        today: { lent_and_kept_minus_owed: signed(r.start.net), vaddi_each_month: formatPaise(r.vaddi), bank_interest_each_month: formatPaise(r.bankInterest), kept_each_month: signed(r.kept) },
        months_to_zero: r.zeroIn ?? 'never at this rate', zero_by: r.zeroBy,
        vaddi_now: vaddiText(r.lendsAt), vaddi_that_covers_bank_interest: vaddiText(r.toCover) ?? 'none up to ₹20',
        amount_to_have_lent_at_todays_vaddi_to_cover_bank_interest: r.lentToCover && formatPaise(r.lentToCover),
        [`vaddi_that_reaches_zero_in_${span}_months`]: vaddiText(r.toReachZero) ?? 'none up to ₹20',
        months: r.points.filter((p) => p.month % step === 0 || p.month === span).map((p) => ({ month: p.month, money_kept: signed(p.cash), owed: formatPaise(p.owed), lent_and_kept_minus_owed: signed(p.net) })),
        assumes: 'Borrowers keep the principal and pay vaddi monthly; bank loans without EMI are renewed at the same rate; nothing is spent from the money kept.',
      }
    },
  },
  {
    name: 'loan_interest', title: 'Interest on an amount',
    description: 'Works out interest, or an EMI, on any amount: at a vaddi or a yearly percent, for some months or between two dates.',
    params: {
      principal: amount('Amount'), vaddi: vaddi('Vaddi'), yearly_percent: percent('Bank rate, instead of vaddi'),
      months: months('How many months; 12 if left out'), from: date('Start, instead of months'), to: date('End, with from'),
      emi: { type: 'boolean', description: 'Repay by equal monthly instalments over the months' },
      compound_yearly: { type: 'boolean', description: 'Add unpaid interest to the principal each year' },
    },
    required: ['principal'],
    run: (book, a) => {
      if ((a.vaddi === undefined) === (a.yearly_percent === undefined)) throw new Error('Give either vaddi or yearly_percent')
      const principal = hundredths(a.principal)!
      if (principal < 1) throw new Error('principal must be more than 0')
      const annualBps = a.vaddi === undefined ? hundredths(a.yearly_percent)! : vaddiToAnnualBps(hundredths(a.vaddi)!)
      const span = Math.round(Number(a.months ?? 12))
      const from = String(a.from ?? book.today), to = String(a.to ?? addMonths(from, span))
      if (!isDate(from) || !isDate(to) || to < from) throw new Error('Dates must be YYYY-MM-DD, with to after from')
      const base = { interest_each_month: formatPaise(monthlyInterest(principal, annualBps)), rate: `${annualBps / 100}% a year` }
      if (a.emi) {
        const plan = emiSchedule(principal, annualBps, span)
        const interest = plan.reduce((sum, i) => sum + i.interest, 0)
        return { ...base, emi: formatPaise(plan[0]!.interest + plan[0]!.principal), months: span, total_interest: formatPaise(interest), total_repaid: formatPaise(principal + interest) }
      }
      const interest = loanStatus({ principal, annualBps, startDate: from, compounding: a.compound_yearly ? 'yearly' : 'none' }, [], to)
      const total = interest.interestDue + interest.principalDue - principal
      return { ...base, from, to, total_interest: formatPaise(total), principal_plus_interest: formatPaise(principal + total) }
    },
  },
  {
    name: 'calculate', title: 'Calculator',
    description: 'Works out a sum exactly. Use it for every sum the other tools do not already give.',
    params: { expression: { type: 'string', description: 'Like (200000 / 7250) or 125000 * 2%' } },
    required: ['expression'],
    run: (_, { expression }) => ({ result: calculate(String(expression)).toLocaleString('en-IN', { maximumFractionDigits: 2 }) }),
  },
]

/** Only the parts of JSON Schema that every service accepts. */
export const jsonSchema = ({ params, required = [] }: Tool) => ({ type: 'object' as const, properties: params, required })

/** Checks what the AI asked for before running it. A mistake comes back as text the AI can act on. */
export function runTool(book: Book, name: string, input: unknown): { ok: boolean; result: unknown } {
  setPlace(book.lender) // another person's request may have run since
  const tool = tools.find((t) => t.name === name)
  const fail = (error: string) => ({ ok: false, result: { error } })
  if (!tool) return fail(`There is no tool called ${name}`)
  if (input !== undefined && (typeof input !== 'object' || input === null || Array.isArray(input))) return fail('Arguments must be an object')
  const args: Args = {}
  for (const [key, value] of Object.entries(input ?? {})) {
    if (value === null || value === '') continue // some models fill in what they leave out
    const param = Object.hasOwn(tool.params, key) ? tool.params[key]! : undefined
    if (!param) return fail(`${name} does not take ${key}`)
    if (typeof value !== param.type || (typeof value === 'number' && !Number.isFinite(value))) return fail(`${key} must be a ${param.type}`)
    if (param.enum && !param.enum.includes(value as string)) return fail(`${key} must be one of ${param.enum.join(', ')}`)
    if (typeof value === 'number' && (value < (param.minimum ?? -Infinity) || value > (param.maximum ?? Infinity))) return fail(`${key} must be from ${param.minimum} to ${param.maximum}`)
    args[key] = value as Args[string]
  }
  const missing = tool.required?.find((key) => args[key] === undefined)
  if (missing) return fail(`${name} needs ${missing}`)
  try {
    return { ok: true, result: tool.run(book, args) }
  } catch (e) {
    return fail((e as Error).message)
  }
}
