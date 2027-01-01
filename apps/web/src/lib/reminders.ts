import { translate, type Lang } from '@/i18n/all'
import { addDays } from './alerts'
import type { Book } from './book'
import { duesAhead, type AheadItem } from './dues-ahead'
import { formatPaise } from './money'

/** One notification of the phone app, at 9 in the morning of a day. */
export type Reminder = { on: string; title: string; body: string; url: string }

const DAYS = 60 // an iPhone keeps 64 at most, and every visit to the book plans them again

/** What the phone says on each coming morning when something is due that day or the next. Amounts only: anyone can read a locked screen. */
export function remindersOf(book: Book, lang: Lang): Reminder[] {
  const ahead = duesAhead(book, addDays(book.today, DAYS)).filter((item) => item.amount > 0)
  const say = (items: AheadItem[]) => ([['lent', 'pushCollect'], ['owe', 'pushPay']] as const).flatMap(([side, words]) => {
    const due = items.filter((item) => item.side === side)
    return due.length ? [translate(lang, words, { count: new Set(due.map(({ id }) => id)).size, amount: formatPaise(due.reduce((sum, { amount }) => sum + amount, 0)) })] : []
  }).join(' ')
  return Array.from({ length: DAYS }, (_, day) => addDays(book.today, day)).flatMap((on) => {
    const now = ahead.filter(({ date }) => date === on), next = ahead.filter(({ date }) => date === addDays(on, 1))
    const both = [...now, ...next]
    if (!both.length) return []
    return [{
      on,
      title: translate(lang, now.length ? 'dueToday' : 'dueTomorrow'),
      body: !now.length ? say(next) : !next.length ? say(now) : `${say(now)} ${translate(lang, 'remindTomorrow', { what: say(next) })}`,
      url: both.some(({ side }) => side === 'lent') ? '/collect' : '/owe',
    }]
  })
}
