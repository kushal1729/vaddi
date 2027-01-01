'use client'
import { ChevronRight, UserRound } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { DueChip, dueDateOf, Heading, personHref, Portrait, SearchBox, useFirst } from '@/components/parts'
import { useContact } from '@/components/person-picker'
import { ScoreBadge } from '@/components/score'
import { useI18n, type Key } from '@/i18n'
import { formatPaise } from '@/lib/money'
import { findPeople, orders, sortPeople, type Order } from '@/lib/people'
import { AddPerson } from './form'
import { PersonPage } from './person'

const orderNames: Record<Order, Key> = { attention: 'sortAttention', score: 'sortScore', name: 'name' }

export default function People() {
  const id = useSearchParams().get('id')
  return id ? <PersonPage key={id} id={id} /> : <Everyone />
}

function Everyone() {
  const { t } = useI18n()
  const router = useRouter()
  const { book } = useBook()
  const contact = useContact()
  const adding = useSearchParams().has('add')
  const [typed, setTyped] = useState('')
  const [order, setOrder] = useState<Order>('attention')
  const due = new Map<string, string>()
  for (const loan of book.lent) {
    const date = dueDateOf(loan)
    if (date && date < (due.get(loan.borrower_id) ?? '9999')) due.set(loan.borrower_id, date)
  }
  const found = sortPeople(findPeople(book.people, typed), order, due)
  const [first, more] = useFirst(found)
  return (
    <>
      <Heading title={t('people')} detail={t(book.people.length ? 'peopleLine' : 'peopleEmpty', { count: book.people.length, running: book.people.filter((p) => p.running > 0).length })}>
        {book.people.length > 0 && <Link href="/people?add" scroll={false} className="button">{t('personAdd')}</Link>}
      </Heading>
      {book.people.length === 0 && (
        <div className="panel grid justify-items-start gap-5">
          <span aria-hidden data-side="lent" className="flex -space-x-3">
            {[0, 1, 2].map((n) => <span key={n} className="grid size-14 place-items-center rounded-full bg-tint text-side ring-4 ring-surface"><UserRound size={26} /></span>)}
          </span>
          <p className="max-w-lg text-lg leading-relaxed">{t('peopleFirst')}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/people?add" scroll={false} className="button">{t('personAdd')}</Link>
            <Link href="/lent?add" className="button quiet">{t('addLent')}</Link>
          </div>
        </div>
      )}
      {book.people.length > 0 && (
        <div className="grid gap-4 @2xl:grid-cols-[1fr_auto] @2xl:items-end">
          <SearchBox label={t('personFind')} value={typed} onChange={setTyped} />
          <label className="flex items-center gap-3">
            <span className="optical shrink-0 text-ink-soft">{t('sortBy')}</span>
            <span className="field grow"><select value={order} onChange={(e) => setOrder(e.target.value as Order)}>{orders.map((one) => <option key={one} value={one}>{t(orderNames[one])}</option>)}</select></span>
          </label>
        </div>
      )}
      {found.length > 0 && <div className="grid">
        <ul className="panel divide-y divide-line py-0! sm:py-0!">
          {first.map((person) => {
            const date = due.get(person.id)
            return (
              <li key={person.id}>
                <Link href={personHref(person.id)} className="group -mx-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-paper sm:-mx-6 sm:px-6 @3xl:grid-cols-[auto_minmax(0,1fr)_auto_9rem_auto]">
                  <Portrait side="lent" name={person.name} photo={person.photo} />
                  <span className="min-w-0 @max-xs:col-span-2">
                    <span className="block truncate text-lg leading-snug font-semibold">{person.name}</span>
                    <span className="block text-sm break-words text-ink-soft">{contact(person)}</span>
                  </span>
                  <span className="flex flex-wrap gap-2 @max-3xl:order-last @max-3xl:col-span-2 @max-3xl:col-start-2 @3xl:justify-end">
                    {date && date <= book.today && <DueChip date={date} />}
                    {person.loanCount > 0 && <ScoreBadge score={person.score} />}
                  </span>
                  <span className="text-right @max-3xl:self-start @max-xs:col-span-2 @max-xs:col-start-2 @max-xs:flex @max-xs:flex-wrap @max-xs:items-baseline @max-xs:gap-x-3">
                    {person.running > 0 && <span className="amount block text-lg leading-snug">{formatPaise(person.principalOut)}</span>}
                    <span className="block text-sm text-ink-soft">{person.loanCount ? t('runningCount', { count: person.running }) : t('personNoLoans')}</span>
                  </span>
                  <ChevronRight aria-hidden size={20} className="hidden text-edge transition-transform group-hover:translate-x-0.5 @3xl:block" />
                </Link>
              </li>
            )
          })}
        </ul>
        {more}
      </div>}
      {book.people.length > 0 && found.length === 0 && <p role="status" className="text-ink-soft">{t('personNone')}</p>}
      {adding && <AddPerson onClose={() => router.replace('/people', { scroll: false })} />}
    </>
  )
}
