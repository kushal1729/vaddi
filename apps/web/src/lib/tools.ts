import { addMonths, emiSchedule, loanStatus, monthlyInterest, vaddiToAnnualBps, type BrokenMonth } from '@vaddi/engine'
import { lookAhead, vaddiRate } from './ahead'
import { duesOf, type BankLoan, type Book, type LedgerLine, type LentLoan } from './book'
import { calculate } from './calculator'
import { duesAhead } from './dues-ahead'
import { formatPaise } from './money'
import { lakhs, setPlace } from './place'
import { owedOn, yearReport, type Figures } from './report'

/**
 * What an AI may do with the book: read it, and have the engine work things out. Nothing here can change it.
 * The app's own assistant uses these on a book without names; AI apps connected from outside (/mcp) see the names.
 * Phone numbers, places, notes, photos, proofs and the repayment score are in no answer.
 */
type Param = { type: 'number' | 'string' | 'boolean'; description: string; enum?: string[]; minimum?: number; maximum?: number }
type Args = Record<string, number | string | boolean | undefined>
/** `most` is how many loans to list: an answer in the app needs a few, a review of the whole book needs them all. */
export type Tool = { name: string; title: string; description: string; params: Record<string, Param>; required?: string[]; run: (book: Book, args: Args, most: number) => unknown }

const amount = (description: string): Param => ({ type: 'number', description, minimum: 0, maximum: 1e10 })
const vaddi = (description: string): Param => ({ type: 'number', description: `${description}, like 2 or 1.5`, minimum: 0, maximum: 20 })
const percent = (description: string): Param => ({ type: 'number', description, minimum: 0, maximum: 100 })
const months = (description: string): Param => ({ type: 'number', description, minimum: 1, maximum: 600 })
const date = (description: string): Param => ({ type: 'string', description: `${description}, YYYY-MM-DD` })
const who: Param = { type: 'string', description: 'The person or bank asked about, exactly as the question has it: a name or a code' }
const side = (description = 'lent: money given to people. borrowed: bank loans'): Param => ({ type: 'string', enum: ['lent', 'borrowed'], description })

const hundredths = (value: unknown) => (value === undefined ? undefined : Math.round(Number(value) * 100)) // an amount to paise, or percent to basis points
const vaddiText = (paise: number | null) => (paise === null ? null : `${formatPaise(paise)} a month per 100 (${(paise * 12) / 100}% a year)`)
const signed = (paise: number) => (paise < 0 ? `-${formatPaise(-paise)}` : formatPaise(paise))
export const isDate = (text: string): boolean => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text)
function dates(...all: string[]) {
  if (!all.every(isDate)) throw new Error('Dates must be YYYY-MM-DD')
}
const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0)

export function summary(book: Book) {
  setPlace(book.lender) // another person's request may have run since
  const { totals: t, progress: p } = book
  const late = book.lent.filter((l) => l.dues.overdue > 0)
  return {
    today: book.today,
    lent_out: { running_loans: book.lent.filter((l) => !l.settled).length, principal: formatPaise(t.lentPrincipal), vaddi_not_yet_collected: formatPaise(t.lentInterest), usual_vaddi_each_month: formatPaise(t.comesIn), average_vaddi: vaddiText(vaddiRate(t.comesIn, t.lentPrincipal)) },
    owed_to_banks: { running_loans: book.bank.filter((b) => !b.settled).length, principal: formatPaise(t.owedPrincipal), interest_not_yet_paid: formatPaise(t.owedInterest), interest_each_month: formatPaise(t.charged), average_rate: vaddiText(vaddiRate(t.charged, t.owedPrincipal)), payments_each_month: formatPaise(t.goesOut) },
    interest_kept_each_month: signed(t.comesIn - t.charged),
    lent_minus_owed_today: signed(t.lentPrincipal + t.lentInterest - t.owedPrincipal - t.owedInterest),
    this_calendar_month: { vaddi_to_collect: formatPaise(p.toCollect), collected_so_far: formatPaise(p.collected), still_to_collect: formatPaise(Math.max(p.toCollect - p.collected, 0)), to_pay_banks: formatPaise(p.toPay), paid_so_far: formatPaise(p.paid), still_to_pay: formatPaise(Math.max(p.toPay - p.paid, 0)) },
    late_now: { loans: late.length, people: new Set(late.map((l) => l.borrower_id)).size, vaddi: formatPaise(sum(late, (l) => l.dues.overdue)) },
    ...(book.leftOut.length > 0 && { loans_missing_from_every_figure: book.leftOut.length }),
  }
}

const code = /^[PB]\d+$/
/** Whether a name is the one asked for: part of a real name, or one of the codes that stand for names. */
function isNamed(name: string, asked: unknown) {
  const wanted = String(asked ?? '').trim()
  if (!wanted) return true
  return code.test(name) ? wanted.split(/[^PB\d]+/).includes(name) : name.toLowerCase().includes(wanted.toLowerCase())
}
const nobody = { count: 0, note: 'No loan fits that name. The spelling may differ from the one in the ledger.' }

type Loan = LentLoan | BankLoan
const nameOf = (loan: Loan) => ('borrower' in loan ? loan.borrower.name : loan.bank_name)
const loansOn = (book: Book, on: unknown): Loan[] => (on === 'lent' ? book.lent : book.bank)
const running = (loans: Loan[]) => loans.filter((l) => !l.settled)
const numbered = (loan: Loan) => ('borrower' in loan ? { who: nameOf(loan), loan: loan.number } : { who: nameOf(loan) })
const late = (loan: Loan) => (loan.dues.overdue > 0 ? { late: formatPaise(loan.dues.overdue), late_since: loan.dues.since } : {})
const next = (loan: Loan) => (loan.dues.next ? { next_due: loan.dues.next.date, next_amount: formatPaise(loan.dues.next.amount) } : {})
const ended = (loan: Loan) => (loan.closing ? { ended_on: loan.closing.closed_on, how: loan.closing.reason === 'written_off' ? 'the rest was given up as lost' : 'closed' } : loan.settled ? { how: 'fully repaid' } : {})
const latest = (lines: LedgerLine[]) => lines.filter((line) => line.reversed === undefined).slice(-6).map((line) => ({ date: line.date, interest: formatPaise(line.interest), principal: formatPaise(line.principal) }))
const inShort = (loan: Loan) => ({ ...numbered(loan), principal_left: formatPaise(loan.principalOut), interest_each_month: formatPaise(each(loan)), ...(loan.dues.overdue > 0 ? late(loan) : next(loan)) })
/** Compared here, because a model that compares two amounts itself is sometimes wrong. */
function top(loans: Loan[], value: (loan: Loan) => number) {
  const most = loans.reduce((best, loan) => (value(loan) > value(best) ? loan : best))
  return { ...numbered(most), amount: formatPaise(value(most)) }
}
const each = (loan: Loan) => ('charged' in loan ? loan.charged : loan.monthly)
function inFull(loan: Loan) {
  const base = { ...numbered(loan), started_on: loan.start_date, principal_at_first: formatPaise(loan.principal_paise), principal_left: formatPaise(loan.principalOut), ...ended(loan), ...late(loan), ...next(loan), ...(loan.final ? { ends_on: loan.final.date, due_at_end: formatPaise(loan.final.amount) } : {}) }
  if ('borrower' in loan) return { ...base, vaddi: vaddiText(loan.rate / 12), vaddi_each_month: formatPaise(loan.monthly), vaddi_not_yet_collected: formatPaise(loan.vaddiOut) }
  return { ...base, kind: loan.kind, rate: `${loan.rate / 100}% a year`, interest_each_month: formatPaise(loan.charged), repaid_by: loan.repayment === 'emi' ? `EMI ${formatPaise(loan.emi_paise!)}, ${loan.emisPaid} of ${loan.emi_months} paid` : loan.repayment === 'interest' ? 'interest monthly, principal at the end' : 'everything at the end' }
}
const dueNames = { whatVaddi: 'vaddi', whatPrincipalBack: 'principal back', whatEmi: 'EMI', whatInterest: 'interest', whatPrincipal: 'principal', whatFull: 'principal and interest' }

export const tools: Tool[] = [
  {
    name: 'book_summary', title: 'Summary of the book', params: {},
    description: 'Totals today: money lent out, money owed to banks, interest each month on both sides, what is kept, and this month’s collections. Start here.',
    run: (book) => summary(book),
  },
  {
    name: 'find_loans', title: 'Loans',
    description: 'Lists running loans: what is left, interest each month, what is late or due next. late_only: who has not paid. With who: full details and latest payments of that person or bank.',
    params: { side: side(), who, late_only: { type: 'boolean', description: 'Only loans with a payment overdue' }, first: { type: 'string', enum: ['latest_paid', 'biggest', 'next_due'], description: 'Which to list first' } },
    required: ['side'],
    run: (book, a, most) => {
      const found = loansOn(book, a.side).filter((l) => (a.who ? isNamed(nameOf(l), a.who) : !l.settled) && !(a.late_only && l.dues.overdue <= 0))
      if (!found.length && a.who) return nobody
      const soonest = (l: Loan) => l.dues.since ?? l.dues.next?.date ?? '9999'
      found.sort((x, y) => (a.first === 'biggest' ? y.principalOut - x.principalOut : a.first === 'next_due' ? soonest(x).localeCompare(soonest(y)) : y.dues.overdue - x.dues.overdue || y.principalOut - x.principalOut))
      const full = Boolean(a.who) || most > 100
      const loans = found.slice(0, a.who ? Math.min(most, 12) : most).map((l) => (full ? { ...inFull(l), ...(a.who && found.length <= 4 ? { latest_payments: latest(l.lines) } : {}) } : inShort(l)))
      return { count: found.length, people_or_banks: new Set(found.map((l) => ('borrower' in l ? l.borrower_id : l.bank_name))).size, principal_left: formatPaise(sum(found, (l) => l.principalOut)), late: formatPaise(sum(found, (l) => l.dues.overdue)), ...(found.length > 1 ? { most_principal_left: top(found, (l) => l.principalOut), most_interest_each_month: top(found, each) } : {}), loans, ...(found.length > loans.length ? { note: `Only ${loans.length} are listed. The totals count all.` } : {}) }
    },
  },
  {
    name: 'repayment_record', title: 'How someone has repaid',
    description: 'What is recorded about how a person paid the vaddi on each of their loans: months on time, late and unpaid, the last payment, promises. Facts only.',
    params: { who }, required: ['who'],
    run: (book, a, most) => {
      const found = book.lent.filter((l) => isNamed(nameOf(l), a.who))
      if (!found.length) return nobody
      return found.slice(0, Math.min(most, 8)).map((l) => {
        const dues = duesOf(l, book.today)
        const month = ({ date: on, daysLate }: (typeof dues)[number]) => `${on.slice(0, 7)}: ${daysLate} days`
        const paidLate = dues.filter((d) => d.paidOn && d.daysLate > 3), unpaid = dues.filter((d) => !d.paidOn)
        const promise = l.followUps.filter((f) => f.promised_on).map((f) => f.promised_on!).sort().at(-1)
        return {
          ...numbered(l), started_on: l.start_date, ...ended(l), months_due: dues.length, paid_on_time: dues.length - paidLate.length - unpaid.length,
          paid_late: paidLate.slice(-6).map(month), not_paid: unpaid.slice(-6).map(month), late_months: paidLate.length, unpaid_months: unpaid.length,
          vaddi_paid: formatPaise(l.status.interestCollected), principal_returned: formatPaise(l.principal_paise - l.stillOut), principal_left: formatPaise(l.principalOut),
          last_payment: latest(l.lines).at(-1) ?? 'none', ...(promise ? { promised_to_pay_on: promise } : {}),
        }
      })
    },
  },
  {
    name: 'due_between', title: 'What falls due',
    description: 'What people should pay and what is due to banks up to a day, or between two days ahead. Without from, it also counts what is late already.',
    params: { from: date('First day, if later than today'), to: date('Last day'), side: side('Leave out for both') },
    required: ['to'],
    run: (book, a, most) => {
      const from = String(a.from ?? ''), to = String(a.to)
      dates(to, ...(from ? [from] : []))
      if (to < book.today) throw new Error('These days are over: use past_payments')
      if (to > addMonths(book.today, 24)) throw new Error('At most 24 months ahead')
      const items = duesAhead(book, to).filter((i) => i.amount > 0 && i.date >= from && (!a.side || (a.side === 'lent') === (i.side === 'lent')))
      const total = (on: 'lent' | 'owe', isLate: boolean) => formatPaise(sum(items, (i) => (i.side === on && i.date < book.today === isLate ? i.amount : 0)))
      return {
        from: from || book.today, to,
        to_collect: total('lent', false), to_pay_banks: total('owe', false), ...(from ? {} : { late_from_people: total('lent', true), late_to_banks: total('owe', true) }),
        items: items.slice(0, most).map((i) => ({ date: i.date, who: i.name, ...(i.number ? { loan: i.number } : {}), what: dueNames[i.what as keyof typeof dueNames], amount: formatPaise(i.amount) })),
        ...(items.length > most ? { note: `Only the first ${most} of ${items.length} are listed. The totals count all.` } : {}), assumes: 'Each amount is paid on its day.',
      }
    },
  },
  {
    name: 'amount_to_close', title: 'Amount that closes a loan',
    description: 'Principal and interest that close a loan on a day, by the lender’s own rule for a broken month.',
    params: { side: side(), who, on: date('The day; today if left out') },
    required: ['side', 'who'],
    run: (book, a) => {
      const on = String(a.on ?? book.today)
      dates(on)
      if (on > addMonths(book.today, 120)) throw new Error('At most 10 years ahead')
      const found = running(loansOn(book, a.side)).filter((l) => isNamed(nameOf(l), a.who) && l.start_date <= on)
      if (!found.length) return nobody
      return found.slice(0, 12).map((l) => {
        const owed = owedOn(l, on, 'borrower' in l ? ((book.lender?.broken_month ?? 'days') as BrokenMonth) : 'days')
        return { ...numbered(l), on, principal: formatPaise(owed.principal), interest: formatPaise(owed.interest), total: formatPaise(owed.principal + owed.interest), ...(owed.ahead ? { interest_paid_ahead: formatPaise(owed.ahead) } : {}) }
      })
    },
  },
  {
    name: 'past_payments', title: 'Money in a period',
    description: 'What was received and paid between two dates, such as a month or a year: vaddi, principal, bank interest, new loans, losses. With who: only that person or bank.',
    params: { from: date('First day'), to: date('Last day; today if left out'), who },
    required: ['from'],
    run: (book, a) => {
      const from = String(a.from), to = String(a.to ?? book.today)
      dates(from, to)
      const report = yearReport(book, { name: '', from, to })
      const [lent, bank] = [report.lent, report.bank].map((rows: { loan: Loan; figures: Figures }[]) => {
        const some = rows.filter(({ loan }) => isNamed(nameOf(loan), a.who))
        return (part: keyof Figures) => sum(some, ({ figures }) => figures[part])
      }) as [(part: keyof Figures) => number, (part: keyof Figures) => number]
      return {
        from, to: report.to, vaddi_received: formatPaise(lent('interest')), principal_received: formatPaise(lent('returned')), newly_lent: formatPaise(lent('given')), given_up_as_lost: formatPaise(lent('letGo')),
        interest_paid_to_banks: formatPaise(bank('interest')), principal_paid_to_banks: formatPaise(bank('returned')), newly_borrowed: formatPaise(bank('given')), interest_kept: signed(lent('interest') - bank('interest')),
      }
    },
  },
  {
    name: 'look_ahead', title: 'Months ahead',
    description: 'Projects the ledger month by month: when what was lent plus what was kept covers all that is owed ("coming to zero"), what vaddi covers the bank interest, what vaddi gets to zero in a given time, and what changes if more is lent or borrowed. To compare two plans, call it once for each.',
    params: {
      months: months('How far to look; 12 if left out'),
      cash_in_hand: amount('Money already kept aside'),
      lend_more: amount('Extra money to lend'), lend_more_vaddi: vaddi('Vaddi on the extra money'),
      borrow_more: amount('Extra bank loan, interest paid monthly'), borrow_more_rate: percent('Its rate, percent a year'),
      vaddi_on_everything: vaddi('Try this vaddi on all money lent'),
      collected_percent: { type: 'number', description: 'Share of the vaddi that really comes in; 100 if left out', minimum: 0, maximum: 100 },
      repay_bank_early: { type: 'boolean', description: 'Use the money kept each month to repay the costliest bank loan' },
      take_out_each_month: amount('Money taken out every month for something else, such as the household'),
    },
    run: (book, a) => {
      if (a.lend_more && a.lend_more_vaddi === undefined) throw new Error('Give lend_more_vaddi with lend_more')
      if (a.borrow_more && a.borrow_more_rate === undefined) throw new Error('Give borrow_more_rate with borrow_more')
      const span = Math.round(Number(a.months ?? 12))
      const r = lookAhead(book, span, {
        cash: hundredths(a.cash_in_hand), lendMore: hundredths(a.lend_more), lendVaddi: hundredths(a.lend_more_vaddi),
        borrowMore: hundredths(a.borrow_more), borrowBps: hundredths(a.borrow_more_rate), allVaddi: hundredths(a.vaddi_on_everything),
      }, { collected: a.collected_percent === undefined ? undefined : Math.round(Number(a.collected_percent)), repay: Boolean(a.repay_bank_early), spend: hundredths(a.take_out_each_month) })
      const end = r.end
      return {
        today: { lent_and_kept_minus_owed: signed(r.start.net), vaddi_each_month: formatPaise(r.vaddi), bank_interest_each_month: formatPaise(r.bankInterest), kept_each_month: signed(r.kept) },
        months_to_zero: r.zeroIn ?? 'never at this rate', zero_by: r.zeroBy,
        vaddi_now: vaddiText(r.lendsAt), vaddi_that_covers_bank_interest: vaddiText(r.toCover) ?? 'none up to 20',
        amount_to_have_lent_at_todays_vaddi_to_cover_bank_interest: r.lentToCover && formatPaise(r.lentToCover),
        [`vaddi_that_reaches_zero_in_${span}_months`]: vaddiText(r.toReachZero) ?? 'none up to 20',
        [`after_${span}_months`]: { money_kept: signed(end.cash), owed: formatPaise(end.owed), lent_and_kept_minus_owed: signed(end.net) },
        assumes: `People keep the principal and pay vaddi monthly; bank loans without EMI are renewed at the same rate; ${a.take_out_each_month ? 'only the given amount is' : 'nothing is'} taken out.`,
      }
    },
  },
  {
    name: 'loan_interest', title: 'Interest on an amount',
    description: 'Interest or an EMI on any amount, at a vaddi or a yearly percent, for some months or between two dates.',
    params: {
      principal: amount('Amount'), vaddi: vaddi('Vaddi'), yearly_percent: percent('Bank rate, instead of vaddi'),
      months: months('How many months; 12 if left out'), from: date('Start, instead of months'), to: date('End, with from'),
      emi: { type: 'boolean', description: 'Repay by equal monthly instalments' },
      compound_yearly: { type: 'boolean', description: 'Add unpaid interest to the principal each year' },
    },
    required: ['principal'],
    run: (book, a) => {
      if ((a.vaddi === undefined) === (a.yearly_percent === undefined)) throw new Error('Give either vaddi or yearly_percent')
      const principal = hundredths(a.principal)!
      if (principal < 1) throw new Error('principal must be more than 0')
      const annualBps = a.vaddi === undefined ? hundredths(a.yearly_percent)! : vaddiToAnnualBps(hundredths(a.vaddi)!)
      const span = Math.round(Number(a.months ?? 12))
      const from = String(a.from ?? book.today)
      dates(from)
      const to = String(a.to ?? addMonths(from, span))
      dates(to)
      if (to < from) throw new Error('to must be after from')
      const base = { interest_each_month: formatPaise(monthlyInterest(principal, annualBps)), rate: `${annualBps / 100}% a year` }
      if (a.emi) {
        const plan = emiSchedule(principal, annualBps, span)
        const interest = sum(plan, (i) => i.interest)
        return { ...base, emi: formatPaise(plan[0]!.interest + plan[0]!.principal), months: span, total_interest: formatPaise(interest), total_repaid: formatPaise(principal + interest) }
      }
      const status = loanStatus({ principal, annualBps, startDate: from, compounding: a.compound_yearly ? 'yearly' : 'none' }, [], to)
      const total = status.interestDue + status.principalDue - principal
      return { ...base, from, to, total_interest: formatPaise(total), principal_plus_interest: formatPaise(principal + total) }
    },
  },
  {
    name: 'calculate', title: 'Calculator',
    description: 'Works out a sum exactly. For every sum the other tools do not already give.',
    params: { expression: { type: 'string', description: 'Like (200000 / 7250) or 125000 * 2%' } },
    required: ['expression'],
    run: (book, { expression }) => ({ result: calculate(String(expression)).toLocaleString(lakhs.has(book.lender?.country ?? 'IN') ? 'en-IN' : 'en-US', { maximumFractionDigits: 2 }) }),
  },
]

/** Only the parts of JSON Schema that every service accepts. Limits are checked below, so they are not repeated here. */
export const jsonSchema = ({ params, required = [] }: Pick<Tool, 'params' | 'required'>) => ({
  type: 'object' as const, required,
  properties: Object.fromEntries(Object.entries(params).map(([key, { type, description, enum: options }]) => [key, { type, description, ...(options && { enum: options }) }])),
})

/** Checks what the AI asked for before it is used. A mistake comes back as text the AI can act on. */
export function readArgs({ name, params, required }: Pick<Tool, 'name' | 'params' | 'required'>, input: unknown): Args {
  if (input !== undefined && (typeof input !== 'object' || input === null || Array.isArray(input))) throw new Error('Arguments must be an object')
  const args: Args = {}
  for (const [key, value] of Object.entries(input ?? {})) {
    if (value === null || value === '') continue // some models fill in what they leave out
    const param = Object.hasOwn(params, key) ? params[key]! : undefined
    if (!param) throw new Error(`${name} does not take ${key}`)
    if (typeof value !== param.type || (typeof value === 'number' && !Number.isFinite(value))) throw new Error(`${key} must be a ${param.type}`)
    if (param.enum && !param.enum.includes(value as string)) throw new Error(`${key} must be one of ${param.enum.join(', ')}`)
    if (typeof value === 'number' && (value < (param.minimum ?? -Infinity) || value > (param.maximum ?? Infinity))) throw new Error(`${key} must be from ${param.minimum} to ${param.maximum}`)
    args[key] = value as Args[string]
  }
  const missing = required?.find((key) => args[key] === undefined)
  if (missing) throw new Error(`${name} needs ${missing}`)
  return args
}
export function runTool(book: Book, name: string, input: unknown, most = 12): { ok: boolean; result: unknown } {
  setPlace(book.lender) // another person's request may have run since
  try {
    const tool = tools.find((t) => t.name === name)
    if (!tool) throw new Error(`There is no tool called ${name}`)
    return { ok: true, result: tool.run(book, readArgs(tool, input), most) }
  } catch (e) {
    return { ok: false, result: { error: (e as Error).message } }
  }
}
