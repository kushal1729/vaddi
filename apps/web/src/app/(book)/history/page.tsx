'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { DownloadRecords } from '@/components/download-records'
import { Heading, HistoryList, SearchBox, useFirst } from '@/components/parts'
import { useI18n, type Key } from '@/i18n'
import type { HistoryItem } from '@/lib/book'
import { formatPaise } from '@/lib/money'

const monthOf = (item: HistoryItem) => item.date.slice(0, 7)
const filters: { side: string | null; label: Key }[] = [{ side: null, label: 'filterAll' }, { side: 'lent', label: 'lent' }, { side: 'owe', label: 'owe' }]
const moved = (items: HistoryItem[], cashIn: boolean) => items.reduce((sum, item) => sum + (item.cashIn === cashIn && item.reversed === undefined ? item.amount : 0), 0)

export default function HistoryPage() {
  const { t, month } = useI18n()
  const { history } = useBook().book
  const side = useSearchParams().get('side')
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLocaleLowerCase()
  const found = history.filter((item) => (!side || item.side === side) && item.name.toLocaleLowerCase().includes(wanted))
  const [first, more] = useFirst(found)
  const whole = Map.groupBy(found, monthOf) // a month's totals count all of it, also what is not drawn yet
  return (
    <>
      <Heading title={t('history')}><DownloadRecords items={found} /></Heading>
      {history.length === 0 ? <p className="text-ink-soft">{t('noHistory')}</p> : (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <nav aria-label={t('filterLabel')} className="flex rounded-control bg-surface p-1 ring-1 ring-line">
              {filters.map((filter) => (
                <Link key={filter.label} replace scroll={false} href={filter.side ? `/history?side=${filter.side}` : '/history'} aria-current={side === filter.side ? 'true' : undefined} className="flex min-h-9 items-center rounded-md px-4 optical font-medium text-ink-soft transition-colors hover:text-ink aria-[current=true]:bg-ink aria-[current=true]:text-surface">{t(filter.label)}</Link>
              ))}
            </nav>
            <SearchBox label={t('search')} value={query} onChange={setQuery} className="grow sm:max-w-xs" />
          </div>
          {found.length === 0 && <p className="text-ink-soft">{t('nothingFound')}</p>}
          {[...Map.groupBy(first, monthOf)].map(([key, items]) => (
            <section key={key} aria-labelledby={`m${key}`} className="panel grid gap-3 [contain-intrinsic-size:auto_20rem] [content-visibility:auto]">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line pb-3">
                <h2 id={`m${key}`} className="panel-title">{month(key, 'long')}</h2>
                <p className="flex gap-5 text-sm text-ink-soft tabular-nums"><span>{t('moneyIn', { amount: formatPaise(moved(whole.get(key)!, true)) })}</span><span>{t('moneyOut', { amount: formatPaise(moved(whole.get(key)!, false)) })}</span></p>
              </div>
              <HistoryList items={items} />
            </section>
          ))}
          {more}
        </>
      )}
    </>
  )
}
