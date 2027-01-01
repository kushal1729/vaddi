import { formatDay, formatSpan, translate, type Key, type Lang } from '@/i18n/all'
import { addDays, daysBetween, hourAt, owedNow, type Alert, type Collect, type Due } from './alerts'
import type { Book, LedgerLine, LentLoan } from './book'
import { formatPaise } from './money'

/** What the app writes for people to read elsewhere: to a borrower, always in their own language, and on the lender's locked screen. */

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const total = (items: { amount: number }[]) => formatPaise(items.reduce((sum, item) => sum + item.amount, 0))

/** Why a loan is in the list, in words: "45 days late, promised 12 Dec 2026 and did not pay". */
export function reason(lang: Lang, { late, soon, promise, broken }: Collect, today: string) {
  const say = (due: Due) => {
    const days = daysBetween(due.date, today)
    if (days > 0) return translate(lang, due.what === 'vaddi' ? 'reasonLate' : 'reasonBackLate', { days: formatSpan(lang, days, 'day') })
    if (due.what === 'principal') return translate(lang, 'reasonBack', { date: formatDay(lang, due.date) })
    return days === 0 ? translate(lang, 'dueToday') : translate(lang, 'dueOn', { date: formatDay(lang, due.date) })
  }
  const parts = (late.length ? late : soon).map(say)
  if (promise) {
    const key = promise.state === 'open' ? 'reasonPromised' : broken > 1 ? 'reasonBrokenMany' : 'reasonBroken'
    parts.push(translate(lang, key, { date: formatDay(lang, promise.on), count: broken }))
  }
  return capital(parts.join(', '))
}

const loanIn = (lang: Lang, loan: LentLoan) =>
  translate(lang, loan.number ? 'msgLoan' : 'msgLoanNew', { principal: formatPaise(loan.principal_paise), number: loan.number }) // the server gives the number
const both = (lang: Lang, interest: number, principal: number) => [
  ...(interest > 0 ? [translate(lang, 'msgInterest', { amount: formatPaise(interest) })] : []),
  ...(principal > 0 ? [translate(lang, 'msgPrincipal', { amount: formatPaise(principal) })] : []),
].join(translate(lang, 'msgAnd'))
const amountOf = (dues: Due[], what: Due['what']) => dues.reduce((sum, due) => sum + (due.what === what ? due.amount : 0), 0)

/** A polite request to pay. It speaks of this one loan only, and never presses harder as time passes. */
export function reminder(lang: Lang, loan: LentLoan, today: string, from: string) {
  const { late, soon } = owedNow(loan, today)
  const asked = late.length ? late : soon
  if (!asked[0]) return ''
  const days = daysBetween(asked[0].date, today)
  const tone: Key = days <= 0 ? 'msgSoon' : days <= 30 ? 'msgLate' : 'msgLong'
  return translate(lang, tone, {
    name: loan.borrower.name, loan: loanIn(lang, loan), date: formatDay(lang, asked[0].date), from,
    what: both(lang, amountOf(asked, 'vaddi'), amountOf(asked, 'principal')),
  }).trim()
}

/** What came in, what it covers, and what is left after it. */
export function receipt(lang: Lang, loan: LentLoan, line: LedgerLine, lender: Book['lender'], owner: string) {
  // Once the principal is back, the interest of the days since the last month is due as well.
  const interest = loan.principalOut ? loan.dues.overdue : loan.vaddiOut
  const left = loan.settled ? translate(lang, 'msgNothingLeft') : translate(lang, 'msgLeft', { principal: formatPaise(loan.principalOut), interest: formatPaise(interest) })
  const from = [lender?.business || owner, lender?.phone, lender?.address, lender?.licence_no && translate(lang, 'msgLicence', { number: lender.licence_no })]
  return translate(lang, 'msgReceipt', {
    name: loan.borrower.name, amount: formatPaise(line.interest + line.principal), date: formatDay(lang, line.date),
    what: both(lang, line.interest, line.principal), loan: loanIn(lang, loan), left, from: from.filter(Boolean).join('\n'),
  }).trim()
}

/** People are not asked for money before 8 in the morning or after 7 in the evening, by the lender's clock. */
export function isDecentHour(zone?: string, now?: number) {
  const hour = hourAt(zone, now)
  return hour >= 8 && hour < 19
}

/** One line for a locked screen: how much, never who. Null when today needs nothing. */
export function daySummary(lang: Lang, alerts: Alert[], today: string): { body: string; url: string } | null {
  const collect = alerts.filter((alert) => alert.side === 'lent' && alert.amount > 0 && alert.date <= today)
  const pay = alerts.filter((alert) => alert.side === 'owe' && alert.date <= addDays(today, 3))
  // Dates further off are mentioned on a few days only, so they do not turn into noise.
  const ahead = alerts.filter((alert) => !collect.includes(alert) && !pay.includes(alert) && [0, 7, 30, 60].includes(daysBetween(today, alert.date)))
  if (!collect.length && !pay.length && !ahead.length) return null
  const loans = (some: Alert[]) => new Set(some.map((alert) => alert.id)).size
  return {
    body: [
      collect.length > 0 && translate(lang, 'pushCollect', { count: loans(collect), amount: total(collect) }),
      pay.length > 0 && translate(lang, 'pushPay', { count: loans(pay), amount: total(pay) }),
      ahead.length > 0 && translate(lang, 'pushAhead', { count: ahead.length }),
    ].filter(Boolean).join(' '),
    url: collect.length ? '/collect' : pay.length ? '/owe' : '/',
  }
}
