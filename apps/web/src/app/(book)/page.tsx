'use client'
import Link from 'next/link'
import { useBook } from '@/components/book-provider'
import { DueLabel } from '@/components/parts'
import { useI18n } from '@/i18n'
import { formatPaise } from '@/lib/money'

export default function Home() {
  const { t } = useI18n()
  const { totals, lent, bank } = useBook().book
  const left = totals.comesIn - totals.goesOut
  const profit = totals.comesIn - totals.charged
  const money = { earned: formatPaise(totals.comesIn), charged: formatPaise(totals.charged) }
  return (
    <>
      {(lent.length > 0 || bank.length > 0) && (
        <section aria-labelledby="month">
          <h1 id="month" className="text-xl font-semibold">{t('eachMonth')}</h1>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <Part side="lent" paise={totals.comesIn} label={t('comesIn')} />
            <Part sign="−" side="owe" paise={totals.goesOut} label={t('goesOut')} />
            <Part sign="=" paise={Math.abs(left)} label={t(left < 0 ? 'shortEachMonth' : 'leftForYou')} />
          </p>
          {bank.length > 0 && lent.length > 0 && (
            <p className="mt-2 text-lg">{profit < 0 ? t('lossLine', { loss: formatPaise(-profit), ...money }) : t('profitLine', { profit: formatPaise(profit), ...money })}</p>
          )}
        </section>
      )}
      <div className="grid gap-8 md:grid-cols-2 md:gap-0">
        <Page side="lent" />
        <Page side="owe" />
      </div>
    </>
  )
}

function Part({ sign, side, paise, label }: { sign?: string; side?: 'lent' | 'owe'; paise: number; label: string }) {
  return (
    <span data-side={side} className="inline-flex flex-wrap items-baseline gap-x-2">
      {sign && <span aria-hidden className="text-2xl">{sign}</span>}
      <strong className="text-3xl font-bold tabular-nums text-side sm:text-4xl">{formatPaise(paise)}</strong> {label}
    </span>
  )
}

/** One of the two facing pages. */
function Page({ side }: { side: 'lent' | 'owe' }) {
  const { t } = useI18n()
  const { totals, items, lent, bank } = useBook().book
  const isLent = side === 'lent'
  const mine = items.filter((item) => item.side === side)
  const none = (isLent ? lent : bank).length === 0
  const [principal, interest] = isLent ? [totals.lentPrincipal, totals.lentInterest] : [totals.owedPrincipal, totals.owedInterest]
  return (
    <section data-side={side} aria-labelledby={side} className={`flex flex-col bg-page ${isLent ? 'rounded-sm md:rounded-r-none' : 'rounded-sm md:rounded-l-none md:shadow-[inset_12px_0_12px_-12px_rgb(27_33_80/0.35)]'}`}>
      <div className={`bg-side px-4 py-4 text-white sm:px-6 ${isLent ? 'rounded-t-sm md:rounded-tr-none' : 'rounded-t-sm md:rounded-tl-none'}`}>
        <h2 id={side} className="text-lg font-semibold">{t(isLent ? 'lentOut' : 'owe')}</h2>
        <p className="text-3xl font-bold tabular-nums">{formatPaise(principal + interest)}</p>
        <p>{t(isLent ? 'principalPlusVaddi' : 'principalPlusInterest', { principal: formatPaise(principal), interest: formatPaise(interest) })}</p>
      </div>
      <div className="flex grow flex-col gap-4 px-4 py-5 sm:px-6">
        {none ? <p className="text-lg">{t(isLent ? 'noneLent' : 'noneOwed')}</p> : (
          <div>
            <h3 className="mb-1 text-xl font-semibold text-side">{t(isLent ? 'collectNow' : 'payNow')}</h3>
            {mine.length === 0 ? <p>{t(isLent ? 'nothingToCollect' : 'nothingToPay')}</p> : (
              <ul>
                {mine.map((item) => (
                  <li key={item.id + item.what} className="border-b border-rule last:border-0">
                    <Link href={`/${side}/${item.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 py-3 hover:bg-tint">
                      <span className="truncate text-lg font-semibold">{item.name}</span>
                      <span className="amount text-lg font-semibold text-side">{formatPaise(item.amount)}</span>
                      <span className="col-span-2 flex flex-wrap justify-between gap-x-4"><DueLabel date={item.date} /><span className="text-ink-soft">{t(item.what)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link href={`/${side}?add`} className="button">{t(isLent ? 'addLent' : 'addOwed')}</Link>
          {!none && <Link href={`/${side}`} className="link">{t('seeAll')}</Link>}
        </div>
      </div>
    </section>
  )
}
