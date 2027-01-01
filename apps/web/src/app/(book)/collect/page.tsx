'use client'
import { CircleAlert, CircleCheck, HandCoins, MessageCircle, NotebookPen, Phone } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Heading, loanHref, Portrait, useFirst, useLoanLine } from '@/components/parts'
import { PaymentSheet } from '@/components/payment'
import { RemindSheet } from '@/components/remind'
import { useI18n, type Key } from '@/i18n'
import { listsOf, toCollect, type Collect } from '@/lib/alerts'
import { reason } from '@/lib/messages'
import { formatPaise } from '@/lib/money'
import { fullPhone } from '@/lib/place'
import { contactName, LogSheet } from './log'

const lists = { all: 'filterAll', late: 'listLate', week: 'listWeek', promised: 'listPromised' } as const satisfies Record<string, Key>
type List = keyof typeof lists
type Task = 'remind' | 'record' | 'call' | 'note'

/** Whom to ask for money, the most urgent first, and everything that is done to collect it. */
export default function Collections() {
  const { t } = useI18n()
  const { book } = useBook()
  const [list, setList] = useState<List>('all')
  // Sheets belong to the page, not to a row: a row leaves the list the moment it is paid.
  const [open, setOpen] = useState<{ task: Task; id: string }>()
  const close = () => setOpen(undefined)
  const rows = toCollect(book)
  const all = listsOf(rows, book.today)
  const [first, more] = useFirst(all[list].rows, 50)
  const loan = open && book.lent.find(({ id }) => id === open.id)
  return (
    <div data-side="lent" className="grid gap-8">
      <Heading title={t('collections')} detail={rows.length > 0 && t('collectIntro')} />
      {rows.length > 0 ? (
        <>
          <fieldset className="@container min-w-0">
            <legend className="sr-only">{t('filterLabel')}</legend>
            <div className="grid gap-3 @xs:grid-cols-2 @2xl:grid-cols-4">
              {(Object.keys(lists) as List[]).map((name) => (
                <label key={name} className="choice place-content-stretch justify-items-start gap-1 px-4 py-3.5 text-left @max-xs:grid-cols-[1fr_auto]">
                  <input type="radio" name="list" value={name} checked={list === name} onChange={() => setList(name)} className="sr-only" />
                  <span className="text-sm font-medium text-ink-soft">{t(lists[name])}</span>
                  <span className="figure text-xl text-ink @max-xs:row-span-2 @max-xs:self-center">{formatPaise(all[name].amount)}</span>
                  <span className="text-sm font-normal text-ink-soft">{t('listCount', { count: all[name].rows.length })}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <section aria-label={t(lists[list])} className="panel grid py-0! sm:py-0!">
            {all[list].rows.length === 0 ? <p className="py-6 text-ink-soft">{t('listEmpty')}</p> : (
              <ul className="divide-y divide-line">{first.map((row) => <Row key={row.loan.id} row={row} onOpen={(task) => setOpen({ task, id: row.loan.id })} />)}</ul>
            )}
            {more}
          </section>
        </>
      ) : book.lent.some(({ settled }) => !settled) ? (
        <p className="panel flex items-center gap-4 text-lg"><CircleCheck aria-hidden size={28} className="shrink-0 text-lent" /><span className="optical">{t('nobodyDue')}</span></p>
      ) : (
        <div className="panel grid justify-items-start gap-4"><p className="text-ink-soft">{t('noneLent')}</p><Link href="/lent?add" className="button">{t('addLent')}</Link></div>
      )}
      {loan && (open.task === 'remind' ? <RemindSheet loan={loan} onClose={close} />
        : open.task === 'record' ? <PaymentSheet side="lent" loan={loan} onClose={close} />
        : <LogSheet loan={loan} start="call" onClose={close} />)}
    </div>
  )
}

function Row({ row, onOpen }: { row: Collect; onOpen: (task: Task) => void }) {
  const { t, day, lang } = useI18n()
  const { today } = useBook().book
  const { lentNumber } = useLoanLine()
  const { loan, late, soon, amount, contact } = row
  const { name, phone, photo } = loan.borrower
  const isLate = late.length > 0
  const ago = (days: number) => new Intl.RelativeTimeFormat(`${lang}-IN-u-nu-latn`, { numeric: 'auto' }).format(-days, 'day')
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-4 py-5 @4xl:grid-cols-[auto_minmax(0,1fr)_auto]">
      <Portrait side="lent" name={name} photo={photo} />
      <div className="grid gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="min-w-0"><Link href={loanHref('lent', loan.id)} className="text-lg leading-snug font-semibold break-words decoration-edge underline-offset-4 hover:underline">{name}</Link> <span className="text-sm whitespace-nowrap text-ink-soft">{lentNumber(loan)}</span></p>
          <p className="figure text-xl">{formatPaise(amount)}</p>
        </div>
        <p className={`flex gap-2 leading-snug ${isLate ? 'font-medium text-late' : ''}`}>{isLate && <CircleAlert aria-hidden size={18} className="mt-px shrink-0" />}{reason(lang, row, today)}</p>
        {isLate && soon[0] && <p className="text-sm">{t('moreSoon', { amount: formatPaise(soon.reduce((sum, due) => sum + due.amount, 0)), date: day(soon[0].date) })}</p>}
        <p className="text-sm text-ink-soft">{contact ? t('lastContact', { what: t(contactName[contact.kind]!), when: ago(contact.days) }) : t('noContact')}</p>
      </div>
      <div className="col-span-full grid grid-cols-2 gap-2 *:px-4 *:last:odd:col-span-2 @max-[16rem]:[&_svg]:hidden @md:col-start-2 @md:flex @md:flex-wrap @4xl:col-start-3 @4xl:items-center">
        <button className="button" aria-label={t('remindWho', { name })} onClick={() => onOpen('remind')}><MessageCircle aria-hidden size={18} />{t('remindShort')}</button>
        <button className="button quiet" aria-label={t('recordFor', { name })} onClick={() => onOpen('record')}><HandCoins aria-hidden size={18} />{t('record')}</button>
        {/* The call itself happens in the phone's own app. Coming back, there is a place to note what was said. */}
        {phone && <a className="button quiet" aria-label={t('callWho', { name })} href={`tel:+${fullPhone(phone)}`} onClick={() => onOpen('call')}><Phone aria-hidden size={18} />{t('callShort')}</a>}
        <button className="button quiet" aria-label={t('noteWho', { name })} onClick={() => onOpen('note')}><NotebookPen aria-hidden size={18} />{t('noteShort')}</button>
      </div>
    </li>
  )
}
