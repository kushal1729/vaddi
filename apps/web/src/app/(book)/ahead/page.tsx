'use client'
import { addMonths } from '@vaddi/engine'
import Link from 'next/link'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Engraving } from '@/components/brand'
import { MonthChart } from '@/components/charts'
import { Choices, Heading } from '@/components/parts'
import { useI18n } from '@/i18n'
import { have, lookAhead, need, vaddiRate } from '@/lib/ahead'
import { formatPaise, parsePercent, parseRupees, plainAmount } from '@/lib/money'

const shares = ['100', '90', '75', '50'] as const
const spans = ['1', '2', '5'] as const // years

export default function Projections() {
  const { t, month, span } = useI18n()
  const { book } = useBook()
  const { totals: now } = book
  const untouched = {
    years: '2' as (typeof spans)[number], share: '100' as (typeof shares)[number], repay: false, spend: '', cash: '', lendMore: '', borrowMore: '',
    lendVaddi: plainAmount(vaddiRate(now.comesIn, now.lentPrincipal) || 200), borrowRate: String((vaddiRate(now.charged, now.owedPrincipal) * 12 || 1200) / 100),
  }
  const [tried, setTried] = useState(untouched)
  if (book.lent.length + book.bank.length === 0) return <Heading title={t('ahead')} detail={t('aheadEmpty')} />

  const set = (change: Partial<typeof tried>) => setTried({ ...tried, ...change })
  const changed = Object.entries(untouched).some(([name, value]) => name !== 'years' && tried[name as keyof typeof tried] !== value)
  const months = Number(tried.years) * 12
  const spend = parseRupees(tried.spend) ?? 0
  const r = lookAhead(book, months, {
    cash: parseRupees(tried.cash) ?? 0, lendMore: parseRupees(tried.lendMore) ?? 0, borrowMore: parseRupees(tried.borrowMore) ?? 0,
    lendVaddi: Math.min(parseRupees(tried.lendVaddi) ?? 0, 2000), borrowBps: Math.min(parsePercent(tried.borrowRate) ?? 0, 10_000),
  }, { collected: Number(tried.share), repay: tried.repay, spend })

  const loses = r.kept < 0
  const [title, figure, line] =
    r.zeroIn === 0 ? [t('zeroAlready'), formatPaise(r.start.net), t('zeroAlreadyLine')]
    : r.zeroIn !== null ? [t('zeroIn'), span(r.zeroIn, 'month'), t('zeroByLine', { month: month(r.zeroBy!, 'long'), gap: formatPaise(-r.start.net) })]
    : loses ? [t('zeroNever'), formatPaise(-r.kept), t(r.vaddi < r.bankInterest ? 'zeroNeverLine' : 'zeroNeverSpendLine')]
    : [t('zeroTooFar'), formatPaise(-r.start.net), t('zeroNeverLine')]
  const rate = (vaddi: number | null) => (now.lentPrincipal === 0 && !parseRupees(tried.lendMore) ? t('notLentAny') : vaddi === null ? t('tooHigh') : formatPaise(vaddi))
  const answers = [
    { label: t('keptEachMonth'), value: `${loses ? '−' : ''}${formatPaise(Math.abs(r.kept))}`, detail: t(spend ? 'keptSpendLine' : 'keptLine', { earned: formatPaise(r.vaddi), charged: formatPaise(r.bankInterest), spent: formatPaise(spend) }) },
    { label: t('coverVaddi'), value: rate(r.toCover), detail: t('coverLine', { rate: formatPaise(r.lendsAt) }) },
    { label: t('zeroVaddi', { time: span(Number(tried.years), 'year') }), value: rate(r.toReachZero), detail: t('zeroVaddiLine') },
  ]
  const step = months / 12
  const points = r.points.filter((p) => p.month % step === 0).map((p) => ({ month: addMonths(`${book.today.slice(0, 7)}-01`, p.month).slice(0, 7), lent: have(p, now.lentInterest), owed: need(p), collected: 0, paid: 0 }))
  const box = (name: 'cash' | 'spend' | 'lendMore' | 'lendVaddi' | 'borrowMore' | 'borrowRate', label: string) => (
    <label className="field">{label}<input inputMode="decimal" autoComplete="off" maxLength={18} value={tried[name]} onChange={(e) => set({ [name]: e.target.value })} aria-invalid={tried[name] !== '' && parseRupees(tried[name]) === null} /></label>
  )
  return (
    <>
      <Heading title={t('ahead')} detail={t('aheadHint')}><Link href="/ask" className="button quiet">{t('askAboutThis')}</Link></Heading>

      <section aria-labelledby="zero" className="vault relative overflow-hidden rounded-sheet bg-vault text-white">
        <Engraving className="absolute -top-52 -right-56 w-[36rem] text-gold/30 sm:-right-44" />
        <div aria-live="polite" className="relative p-6 @2xl:p-8 @4xl:p-10">
          <h2 id="zero" className="font-medium text-white/75">{title}</h2>
          <p className="figure mt-2 text-[clamp(2rem,11vw,3.75rem)] leading-none text-gold">{figure}</p>
          <p className="mt-4 max-w-2xl leading-relaxed text-white/75">{line}</p>
        </div>
        <dl className="relative grid border-t border-white/12 bg-vault/60 @3xl:grid-cols-3 @3xl:divide-x @3xl:divide-white/12">
          {answers.map(({ label, value, detail }) => (
            <div key={label} className="px-6 py-5 @max-3xl:border-b @max-3xl:border-white/12 @max-3xl:last:border-0 @4xl:px-10">
              <dt className="text-sm text-white/75">{label}</dt>
              <dd className="figure mt-1 text-2xl">{value}</dd>
              <dd className="mt-1 text-sm text-white/65">{detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid items-start gap-6 @4xl:grid-cols-[1.25fr_1fr]">
        <div className="grid gap-4">
          <Choices name="years" legend="lookFor" options={spans} value={tried.years} onChange={(years) => set({ years })} show={(years) => <span className="optical">{span(Number(years), 'year')}</span>} />
          <MonthChart title={t('aheadChart')} shape="lines" years points={points} series={[{ key: 'lent', side: 'lent', name: t('youHave') }, { key: 'owed', side: 'owe', name: t('youOwe') }]} />
          <p className="hint leading-relaxed">{t('assumes')}</p>
        </div>
        <section aria-labelledby="try" className="panel grid gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 id="try" className="panel-title">{t('whatIf')}</h2><p className="hint">{t('whatIfHint')}</p></div>
            {changed && <button className="link" onClick={() => setTried({ ...untouched, years: tried.years })}>{t('clearChanges')}</button>}
          </div>
          <Choices name="share" legend="comesInShare" options={shares} value={tried.share} onChange={(share) => set({ share })} show={(share) => <span className="optical">{`${share}%`}</span>} />
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium"><input type="checkbox" checked={tried.repay} onChange={(e) => set({ repay: e.target.checked })} className="size-5 shrink-0 accent-ink" /><span className="optical leading-snug">{t('repayEarly')}</span></label>
          <div className="grid items-end gap-4 @md:grid-cols-2">{box('cash', t('cashInHand'))}{box('spend', t('takeOut'))}</div>
          <div className="grid items-end gap-4 border-t border-line pt-5 @md:grid-cols-2">{box('lendMore', t('lendMore'))}{box('lendVaddi', t('lendMoreVaddi'))}</div>
          <div className="grid items-end gap-4 border-t border-line pt-5 @md:grid-cols-2">{box('borrowMore', t('borrowMore'))}{box('borrowRate', t('borrowMoreRate'))}</div>
        </section>
      </div>
    </>
  )
}
