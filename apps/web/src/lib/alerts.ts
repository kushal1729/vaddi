import { duesOf, type Book, type DueItem, type LentLoan } from './book'
import { today as dayAt } from './place'

const DAY = 86_400_000
const WEEK = 7
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
const sum = (dues: { amount: number }[]) => dues.reduce((total, due) => total + due.amount, 0)

export type Due = { what: 'vaddi' | 'principal'; date: string; amount: number }
/** What a borrower can be asked for now: anything late, and what falls due within a week. The oldest is first. */
export function owedNow({ dues, final }: LentLoan, today: string) {
  const all: Due[] = []
  if (dues.overdue > 0) all.push({ what: 'vaddi', date: dues.since!, amount: dues.overdue })
  if (dues.next) all.push({ what: 'vaddi', ...dues.next })
  if (final) all.push({ what: 'principal', ...final })
  all.sort((a, b) => a.date.localeCompare(b.date))
  return { late: all.filter((due) => due.date < today), soon: all.filter((due) => due.date >= today && due.date <= addDays(today, WEEK)) }
}

/** Newest first, also when one was added on this device a moment ago. */
export const contactsOf = (loan: LentLoan) => loan.followUps.toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
/** The day something was written down, where the lender is. */
export const dayOf = (at: string) => dayAt(undefined, Date.parse(at))

/** The hour on the clock at a place, from 0 to 23. */
export function hourAt(zone?: string, now = Date.now()) {
  const hour = (timeZone?: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now))
  try {
    return hour(zone)
  } catch {
    return hour() // a zone this device does not know
  }
}
/**
 * The day to alert a lender about, or null when it is not their turn: once a day, between 8 in the morning and 9 at night by
 * their own clock. The job runs every hour, so an hour that failed is made up for by the next one.
 */
export function alertDay(zone: string, alerted: string[], now: number) {
  const day = dayAt(zone, now), hour = hourAt(zone, now)
  return hour >= 8 && hour < 21 && !alerted.includes(day) ? day : null
}

/** Promises to pay, newest first, and what came of each. */
function promisesOf(loan: LentLoan, today: string) {
  return contactsOf(loan).filter((contact) => contact.kind === 'promise').map((contact) => {
    const made = dayOf(contact.created_at)
    const on = contact.promised_on!
    // Money on the day of the promise is usually the part that was paid then, not the part that was promised.
    const paid = loan.payments.filter((payment) => payment.date > made || payment.date === on).map((payment) => payment.date)
    const state = paid.some((date) => date <= on) ? 'kept' : paid.length ? 'late' : on < today ? 'broken' : 'open'
    return { id: contact.id, on, state } as const
  })
}

export type Collect = {
  loan: LentLoan
  late: Due[] // its day has passed
  soon: Due[] // today, or within a week
  amount: number // what is late; when nothing is, what falls due this week
  days: number // how late the oldest is; zero or less while its day has not passed
  promise?: { id: string; on: string; state: 'open' | 'broken' } // the newest, while no money has followed it
  broken: number // promises not kept so far
  contact?: { kind: string; days: number } // the last one, and how many days ago
}

/**
 * How soon to ask somebody, most urgent highest. Lateness counts most (full after 90 days), then the amount, then promises
 * not kept, then how long nobody has been in touch (full after two weeks). Whoever named a day that has not come yet waits
 * below everyone else who is late, and whoever is not late yet comes last, nearest day first.
 */
export function urgency({ late, days, amount, broken, contact, promise }: Omit<Collect, 'loan'>, most: number, today: string) {
  if (!late.length) return days
  const points = 40 * Math.min(days / 90, 1) + 30 * (amount / most) + 10 * Math.min(broken, 2) + 10 * Math.min((contact?.days ?? 14) / 14, 1)
  return promise?.state === 'open' && promise.on > today ? points : 100 + points
}

/** Every loan with something late or due within a week, the most urgent first. */
export function toCollect({ lent, today }: Book): Collect[] {
  const rows = lent.flatMap((loan): Collect[] => {
    const { late, soon } = owedNow(loan, today)
    const [first] = [...late, ...soon]
    if (!first) return []
    const promises = promisesOf(loan, today)
    const [newest] = promises
    const [contact] = contactsOf(loan)
    return [{
      loan, late, soon, amount: sum(late.length ? late : soon), days: daysBetween(first.date, today),
      promise: newest && (newest.state === 'open' || newest.state === 'broken') ? { ...newest, state: newest.state } : undefined,
      broken: promises.filter(({ state }) => state === 'broken' || state === 'late').length,
      contact: contact && { kind: contact.kind, days: daysBetween(dayOf(contact.created_at), today) },
    }]
  })
  const most = Math.max(...rows.filter((row) => row.late.length).map((row) => row.amount), 1)
  return rows.sort((a, b) => urgency(b, most, today) - urgency(a, most, today) || a.loan.number - b.loan.number)
}

/** The lists on the collections page, each with what it adds up to. */
export function listsOf(rows: Collect[], today: string) {
  const late = rows.filter((row) => row.late.length)
  const week = rows.filter((row) => row.soon.length)
  const promised = rows.filter(({ promise }) => promise?.state === 'open' && promise.on <= addDays(today, WEEK))
  const lateSum = sum(late.flatMap((row) => row.late)), weekSum = sum(week.flatMap((row) => row.soon))
  return {
    all: { rows, amount: lateSum + weekSum },
    late: { rows: late, amount: lateSum },
    week: { rows: week, amount: weekSum },
    promised: { rows: promised, amount: sum(promised) },
  }
}

/** Up to 30 days late, 31 to 60, 61 to 90, and more. Money covers the oldest month first, so the unpaid months are the newest. */
export function ageing(rows: Collect[], today: string) {
  const ages = [0, 0, 0, 0]
  const put = (date: string, amount: number) => { ages[Math.min(Math.floor(Math.max(daysBetween(date, today) - 1, 0) / 30), 3)]! += amount }
  for (const { loan, late } of rows) {
    for (const { what, date, amount } of late) {
      let left = amount
      if (what === 'vaddi') {
        for (const month of duesOf(loan, today).toReversed()) {
          const part = Math.min(left, month.amount)
          put(month.date, part)
          left -= part
        }
      }
      put(date, left) // principal, or vaddi older than the months duesOf looks back on
    }
  }
  return ages
}

export type Alert = {
  key: string
  what: DueItem['what'] | 'promise' | 'note' | 'licence'
  side?: 'lent' | 'owe' // together with id, the loan it is about
  id?: string
  name?: string
  photo?: string
  number?: number
  date: string
  amount: number // 0 when it is not about money
}

/** What needs attention, on both sides of the book. The key stays the same until the matter becomes more pressing. */
export function alertsOf(book: Book): Alert[] {
  const { today, lender } = book
  const alerts: Alert[] = []
  const near = (date: string | null | undefined, days: number) => Boolean(date) && date! <= addDays(today, days)
  const add = (alert: Omit<Alert, 'key'>, about = alert.date) => {
    const stage = alert.date < today ? 'late' : alert.date === today ? 'today' : near(alert.date, WEEK) ? 'week' : 'ahead'
    alerts.push({ ...alert, key: [alert.what, alert.id, about, stage].filter(Boolean).join(':') })
  }
  for (const { loan, promise } of toCollect(book)) {
    if (promise?.state === 'broken') add({ ...lentBase(loan), what: 'promise', date: promise.on, amount: 0 }, promise.id)
  }
  for (const loan of book.lent) {
    if (loan.settled) continue
    const { dues, final, note_until } = loan
    // Named after the month that falls due next, so another unpaid month is new, and part of the money coming in is not.
    if (dues.overdue > 0) add({ ...lentBase(loan), what: 'whatVaddi', date: dues.since!, amount: dues.overdue }, dues.next?.date)
    if (final && near(final.date, 31)) add({ ...lentBase(loan), what: 'whatPrincipalBack', ...final })
    if (near(note_until, 90)) add({ ...lentBase(loan), what: 'note', date: note_until!, amount: 0 })
  }
  for (const loan of book.bank) {
    if (loan.settled) continue
    const base = { side: 'owe', id: loan.id, name: loan.bank_name } as const
    const { dues, final } = loan
    const due = dues.overdue > 0 ? { date: dues.since!, amount: dues.overdue } : dues.next
    if (due && near(due.date, 3)) add({ ...base, what: loan.repayment === 'emi' ? 'whatEmi' : 'whatInterest', ...due }, dues.next?.date)
    if (final && near(final.date, 60)) add({ ...base, what: loan.repayment === 'bullet' ? 'whatFull' : 'whatPrincipal', ...final })
  }
  if (near(lender?.licence_until, 60)) add({ what: 'licence', date: lender!.licence_until!, amount: 0 })
  return alerts.sort((a, b) => a.date.localeCompare(b.date))
}
const lentBase = (loan: LentLoan) => ({ side: 'lent', id: loan.id, name: loan.borrower.name, photo: loan.borrower.photo, number: loan.number }) as const
