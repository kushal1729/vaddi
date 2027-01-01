'use client'
import Link from 'next/link'
import { useBook } from '@/components/book-provider'
import { Engraving } from '@/components/brand'
import { MonthChart } from '@/components/charts'
import { Bar, DueChip, Heading, HistoryList, loanHref, Portrait, type Side } from '@/components/parts'
import { RecordButton } from '@/components/payment'
import { useI18n } from '@/i18n'
import { ageing, toCollect } from '@/lib/alerts'
import { formatPaise } from '@/lib/money'

export default function Overview() {
  const { t, day } = useI18n()
  const { book } = useBook()
  const { lent, bank, months, history } = book
  if (lent.length + bank.length === 0) return <Welcome />
  return (
    <>
      <Heading title={t('home')} detail={day(book.today)} />
      <Vault />
      <section aria-labelledby="month" className="grid gap-4">
        <h2 id="month" className="text-xl font-semibold">{t('thisMonth')}</h2>
        <div className="grid items-start gap-6 @4xl:grid-cols-2">
          <DuePanel side="lent" />
          <div className="grid gap-6"><DuePanel side="owe" /><LateByAge /></div>
        </div>
      </section>
      <div className="grid items-start gap-6 @4xl:grid-cols-2">
        <MonthChart title={t('interestByMonth')} shape="columns" points={months} series={[{ key: 'collected', side: 'lent', name: t('vaddiCollected') }, { key: 'paid', side: 'owe', name: t('bankInterestPaid') }]} />
        <MonthChart title={t('outstanding')} shape="lines" points={months} series={[{ key: 'lent', side: 'lent', name: t('lentToOthers') }, { key: 'owed', side: 'owe', name: t('owedToBanks') }]} />
      </div>
      <section aria-labelledby="recent" className="panel grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 id="recent" className="panel-title">{t('recent')}</h2>
          <Link href="/history" className="link">{t('seeHistory')}</Link>
        </div>
        <HistoryList items={history.slice(0, 5)} />
      </section>
    </>
  )
}

/** The number the whole business turns on: what is earned on money lent, less what the banks charge for it. */
function Vault() {
  const { t } = useI18n()
  const { totals, bank } = useBook().book
  const profit = totals.comesIn - totals.charged
  const left = totals.comesIn - totals.goesOut
  // A rate as people here say it: rupees a month on each ₹100.
  const vaddi = (interest: number, principal: number) => (principal ? Math.round((interest * 100_00) / principal) : 0)
  const rates = [
    { key: 'youLendAt', rate: vaddi(totals.comesIn, totals.lentPrincipal), colour: 'bg-lent-mark' },
    { key: 'youBorrowAt', rate: vaddi(totals.charged, totals.owedPrincipal), colour: 'bg-[#ef8ba2]' },
  ] as const
  const most = Math.max(...rates.map((r) => r.rate), 1)
  const holdings = [
    { label: t('lentOut'), value: totals.lentPrincipal + totals.lentInterest, detail: t('principalPlusVaddi', { principal: formatPaise(totals.lentPrincipal), interest: formatPaise(totals.lentInterest) }) },
    { label: t('youOwe'), value: totals.owedPrincipal + totals.owedInterest, detail: t('principalPlusInterest', { principal: formatPaise(totals.owedPrincipal), interest: formatPaise(totals.owedInterest) }) },
    { label: t('cashLeft'), value: left, detail: t('cashLine', { in: formatPaise(totals.comesIn), out: formatPaise(totals.goesOut) }) },
  ]
  return (
    <section aria-labelledby="profit" className="vault relative overflow-hidden rounded-sheet bg-vault text-white">
      <Engraving className="absolute -top-52 -right-56 w-[36rem] text-gold/30 sm:-right-44" />
      <div className="relative grid gap-8 p-6 @2xl:p-8 @4xl:grid-cols-[1.2fr_1fr] @4xl:items-end @4xl:p-10">
        <div>
          <h2 id="profit" className="font-medium text-white/75">{t(profit < 0 ? 'lossTitle' : 'profitTitle')}</h2>
          <p className="figure mt-2 text-[clamp(2rem,11vw,3.75rem)] leading-none text-gold">{formatPaise(Math.abs(profit))}</p>
          <p className="mt-4 text-white/75">{t('profitFrom', { earned: formatPaise(totals.comesIn), charged: formatPaise(totals.charged) })}</p>
        </div>
        {bank.length > 0 && totals.lentPrincipal > 0 && (
          <dl className="grid gap-4">
            {rates.map(({ key, rate, colour }) => (
              <div key={key} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
                <dt className="text-white/75">{t(key)}</dt>
                <dd className="font-semibold">{t('vaddiEach', { rate: formatPaise(rate) })}</dd>
                <dd aria-hidden className="col-span-2 h-1.5 rounded-full bg-white/10"><span className={`block h-full rounded-full ${colour}`} style={{ width: `${(rate / most) * 100}%` }} /></dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <dl className="relative grid border-t border-white/12 bg-vault/60 @2xl:grid-cols-3 @2xl:divide-x @2xl:divide-white/12">
        {holdings.map(({ label, value, detail }) => (
          <div key={label} className="px-6 py-5 @max-2xl:border-b @max-2xl:border-white/12 @max-2xl:last:border-0 @2xl:px-8 @4xl:px-10">
            <dt className="text-sm text-white/75">{label}</dt>
            <dd className="figure mt-1 text-2xl">{formatPaise(value)}</dd>
            <dd className="mt-1 text-sm text-white/65">{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const SHOWN = 5
/** One side's month: how much is done, and who or what is next, late ones first. */
function DuePanel({ side }: { side: Side }) {
  const { t } = useI18n()
  const { book } = useBook()
  const isLent = side === 'lent'
  const [done, total] = isLent ? [book.progress.collected, book.progress.toCollect] : [book.progress.paid, book.progress.toPay]
  const loans = isLent ? book.lent : book.bank
  const items = book.items.filter((item) => item.side === side)
  return (
    <section data-side={side} aria-labelledby={side} className="panel grid gap-5">
      <div className="grid gap-3">
        <h3 id={side} className="panel-title">{t(isLent ? 'collected' : 'paidToBanks')}</h3>
        <p className="flex flex-wrap items-baseline gap-x-2"><span className="figure text-3xl">{formatPaise(done)}</span> <span className="text-ink-soft">{t('ofTotal', { total: formatPaise(total) })}</span></p>
        <Bar done={done} total={total} />
        <p className="text-sm text-ink-soft">{total === 0 ? t('nothingThisMonth') : done >= total ? t('allDone') : t('stillToGo', { amount: formatPaise(total - done) })}</p>
      </div>
      {loans.length === 0 ? (
        <div className="grid justify-items-start gap-4 border-t border-line pt-5">
          <p className="text-ink-soft">{t(isLent ? 'noneLent' : 'noneOwed')}</p>
          <Link href={`/${side}?add`} className="button quiet">{t(isLent ? 'addLent' : 'addOwed')}</Link>
        </div>
      ) : (
        <div className="border-t border-line pt-4">
          <h4 className="font-semibold">{t(isLent ? 'collectNow' : 'payNow')}</h4>
          {items.length === 0 ? <p className="mt-2 text-ink-soft">{t(isLent ? 'nothingToCollect' : 'nothingToPay')}</p> : (
            <ul className="divide-y divide-line">
              {items.slice(0, SHOWN).map((item) => (
                <li key={item.id + item.what} className="relative -mx-5 flex items-center gap-4 px-5 py-4 transition-colors hover:bg-paper sm:-mx-6 sm:px-6">
                  <span className="@max-sm:hidden"><Portrait side={side} name={item.name} photo={item.photo} /></span>
                  <span className="grid min-w-0 grow justify-items-start gap-1.5">
                    <Link href={loanHref(side, item.id)} className="max-w-full truncate font-semibold after:absolute after:inset-0">{item.name}</Link>
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><DueChip date={item.date} /><span className="optical text-sm leading-tight text-ink-soft">{item.number ? t('numberAnd', { number: t('loanNumber', { number: item.number }), rest: t(item.what) }) : t(item.what)}</span></span>
                  </span>
                  <span className="grid shrink-0 justify-items-end gap-1.5 @md:flex @md:items-center @md:gap-4">
                    <span className="amount text-lg">{formatPaise(item.amount)}</span>
                    <RecordButton side={side} name={item.name} loan={loans.find((loan) => loan.id === item.id)!} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          {items.length > SHOWN && <Link href={isLent ? '/collect' : '/calendar'} className="link mt-3 inline-block">{t('seeAllDue', { count: items.length })}</Link>}
        </div>
      )}
    </section>
  )
}

/** Everything late, by how long it has waited. The older it is, the harder it is to get back. */
function LateByAge() {
  const { t } = useI18n()
  const { book } = useBook()
  const ages = ageing(toCollect(book), book.today)
  if (!ages.some(Boolean)) return null
  const labels = [t('ageUpTo', { days: 30 }), t('ageBetween', { from: 31, to: 60 }), t('ageBetween', { from: 61, to: 90 }), t('ageOver', { days: 90 })]
  const shade = (i: number) => `color-mix(in oklab, var(--color-late) ${25 * (i + 1)}%, var(--color-late-tint))`
  return (
    <section aria-labelledby="ages" className="panel grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="ages" className="panel-title">{t('lateByAge')}</h3>
        <Link href="/collect" className="link">{t('collections')}</Link>
      </div>
      <span aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">{ages.map((amount, i) => amount > 0 && <span key={i} className="min-w-1" style={{ flexGrow: amount, background: shade(i) }} />)}</span>
      <dl className="grid gap-x-6 gap-y-2 @md:grid-cols-2">
        {ages.map((amount, i) => (
          <div key={i} className="flex items-baseline gap-2.5">
            <dt className="flex grow items-baseline gap-2.5 text-ink-soft"><span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: shade(i) }} />{labels[i]}</dt>
            <dd className="amount">{formatPaise(amount)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Welcome() {
  const { t } = useI18n()
  return (
    <section className="vault relative overflow-hidden rounded-sheet bg-vault p-6 text-white @2xl:p-10 @4xl:p-14">
      <Engraving className="absolute -right-56 -bottom-72 w-[44rem] text-gold/35" />
      <div className="relative">
        <h1 className="max-w-xl text-3xl leading-tight font-semibold @2xl:text-4xl @2xl:leading-tight">{t('heroTitle')}</h1>
        <div className="mt-10 grid max-w-3xl gap-8 @2xl:grid-cols-2">
          {(['lent', 'owe'] as const).map((side) => (
            <div key={side} className="grid content-start justify-items-start gap-5 border-t border-white/20 pt-5">
              <p className="leading-relaxed text-white/80">{t(side === 'lent' ? 'noneLent' : 'noneOwed')}</p>
              <Link href={`/${side}?add`} className="button gold">{t(side === 'lent' ? 'addLent' : 'addOwed')}</Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
