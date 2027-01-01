'use client'
import { bandOf, type Due, type RepaymentScore, type ScorePart } from '@vaddi/engine/score'
import { Check, ChevronRight, CircleAlert, Clock, X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useI18n, type Key } from '@/i18n'
import { duesOf, type LentLoan, type Person } from '@/lib/book'
import { formatPaise } from '@/lib/money'
import { useBook } from './book-provider'
import { useLoanLine } from './parts'

const bands = {
  weak: { word: 'scoreWeak', from: 0, to: 40 },
  care: { word: 'scoreCare', from: 40, to: 60 },
  fair: { word: 'scoreFair', from: 60, to: 80 },
  strong: { word: 'scoreStrong', from: 80, to: 100 },
} satisfies Record<ReturnType<typeof bandOf>, { word: Key; from: number; to: number }>
const steps = Object.keys(bands) as (keyof typeof bands)[]

/** The score in a list: the number, its word, and how many of four steps it reaches. */
export function ScoreBadge({ score: { score } }: { score: RepaymentScore }) {
  const { t } = useI18n()
  if (score === null) return <span className="chip"><span><span className="sr-only">{t('score')}</span> {t('scoreEarly')}</span></span>
  const reached = steps.indexOf(bandOf(score))
  return (
    <span className="chip">
      <span aria-hidden className="-mt-[0.17em] flex h-3 items-end gap-0.5">
        {steps.map((step, i) => <span key={step} className={`w-[3px] rounded-[1px] ${i <= reached ? 'bg-ink' : 'bg-edge/40'}`} style={{ height: `${40 + i * 20}%` }} />)}
      </span>
      <span><span className="sr-only">{t('score')}</span> <strong className="font-semibold text-ink">{score}</strong> {t(bands[steps[reached]!].word)}</span>
    </span>
  )
}

const partNames: Record<ScorePart['key'], Key> = { onTime: 'scoreOnTime', behind: 'scoreBehind', amount: 'scoreAmount', returned: 'scoreReturned', length: 'scoreLength' }
const rules: Key[] = ['scoreRuleOldest', 'scoreRuleRecent', 'scoreRuleShort', 'scoreRuleCaps']

/** How one person has repaid, from 0 to 100, with every reason in words and figures. */
export function ScoreCard({ person, loans }: { person: Person; loans: LentLoan[] }) {
  const { t, span } = useI18n()
  const { lentNumber } = useLoanLine()
  const { score, parts, cap, dues, paidOnTime, behindDays, paid, owed, returns, returnedOnTime, months } = person.score
  const figures: Record<ScorePart['key'], string> = {
    onTime: t('monthsOnTime', { done: paidOnTime, total: dues }),
    behind: behindDays > 0 ? t('scoreBehindLine', { time: span(behindDays, 'day') }) : t('scoreNotBehind'),
    amount: t('scoreAmountLine', { done: formatPaise(paid), total: formatPaise(paid + owed) }),
    returned: t('scoreReturnedLine', { done: returnedOnTime, total: returns }),
    length: t('scoreLengthLine', { time: span(months, 'month') }),
  }
  const unused = (Object.keys(partNames) as ScorePart['key'][]).filter((key) => !parts.some((part) => part.key === key))
  return (
    <section aria-labelledby="score" className="panel grid gap-6">
      <div className="grid gap-5">
        <h2 id="score" className="panel-title">{t('score')}</h2>
        {score === null ? (
          <div>
            <p className="text-2xl font-semibold">{t('scoreEarly')}</p>
            <p className="mt-1 text-ink-soft">{t('scoreEarlyLine', { count: dues })}</p>
          </div>
        ) : (
          <>
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="figure text-5xl leading-none">{score}</span>
              <span className="sr-only">{t('scoreOutOf')}</span>
              <span className="text-2xl font-semibold">{t(bands[bandOf(score)].word)}</span>
            </p>
            <Scale score={score} />
          </>
        )}
        {cap && <p className="flex items-start gap-2.5 rounded-control bg-late-tint px-4 py-3 leading-snug font-medium text-late"><CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />{t(cap === 'lost' ? 'scoreCapLost' : 'scoreCapBehind')}</p>}
        <p className="hint">{t('scoreIsNot')}</p>
      </div>
      {score !== null && (
        <ul className="grid gap-x-10 gap-y-5 border-t border-line pt-6 @xl:grid-cols-2">
          {parts.map(({ key, points }) => (
            <li key={key} className="grid content-start gap-1.5">
              <span className="flex items-baseline justify-between gap-4">
                <span className="font-semibold">{t(partNames[key])}</span>
                <span className="shrink-0 text-sm text-ink-soft tabular-nums">{t('scorePoints', { points })}</span>
              </span>
              <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-ink" style={{ width: `${points}%` }} /></span>
              <span className="text-sm text-ink-soft">{figures[key]}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 border-t border-line pt-6">
        <h3 className="font-semibold">{t('monthsTitle')}</h3>
        {loans.map((loan) => (
          <Fold key={loan.id} open={!loan.settled} title={lentNumber(loan)} detail={<MonthsCount loan={loan} />}>
            <DueMonths loan={loan} />
          </Fold>
        ))}
      </div>
      <div className="border-t border-line pt-6">
        <Fold title={t('scoreHow')}>
          <div className="grid gap-4 text-ink-soft">
            <p>{t('scoreHowLine')}</p>
            <ul className="grid gap-1.5">
              {parts.map(({ key, weight }) => <li key={key} className="flex justify-between gap-4 text-ink"><span>{t(partNames[key])}</span><span className="amount">{t('scoreShare', { share: Math.round(weight * 100) })}</span></li>)}
            </ul>
            {unused.length > 0 && <p>{t('scoreUnused', { parts: unused.map((key) => t(partNames[key])).join(', ') })}</p>}
            <ul className="grid list-disc gap-1.5 pl-5">{rules.map((rule) => <li key={rule}>{t(rule)}</li>)}</ul>
          </div>
        </Fold>
      </div>
    </section>
  )
}

function Scale({ score }: { score: number }) {
  const { t } = useI18n()
  return (
    <div aria-hidden className="grid gap-1.5 text-xs text-ink-soft">
      <div className="relative h-2.5 rounded-full bg-line">
        <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${score}%` }} />
        {steps.slice(1).map((step) => <span key={step} className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-surface" style={{ left: `${bands[step].from}%` }} />)}
        <span className="absolute top-1/2 size-4 -translate-1/2 rotate-45 rounded-[3px] bg-gold ring-2 ring-surface" style={{ left: `${score}%` }} />
      </div>
      <div className="relative mt-1 h-[1.25em] tabular-nums">
        <span className="absolute left-0">{0}</span>
        {steps.slice(1).map((step) => <span key={step} className="absolute -translate-x-1/2" style={{ left: `${bands[step].from}%` }}>{bands[step].from}</span>)}
        <span className="absolute right-0">{100}</span>
      </div>
      <div className="flex text-center leading-tight">
        {steps.map((step) => <span key={step} className={step === bandOf(score) ? 'font-semibold text-ink' : ''} style={{ width: `${bands[step].to - bands[step].from}%` }}>{t(bands[step].word)}</span>)}
      </div>
    </div>
  )
}

/** A part that opens and closes, with something short to read while it is closed. */
function Fold({ title, detail, open, children }: { title: string; detail?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-soft transition-transform group-open:rotate-90" />
        <span className="optical">{title}</span>
        {detail && <span className="optical ml-auto text-right text-sm font-normal text-ink-soft">{detail}</span>}
      </summary>
      <div className="pt-2 pb-3">{children}</div>
    </details>
  )
}

const GRACE = 3 // as in the engine: up to this many days late still counts as on time
const stateOf = (due: Due) => (due.daysLate <= GRACE ? (due.paidOn ? 'onTime' : 'now') : due.paidOn ? 'late' : 'unpaid')
const looks = {
  onTime: { box: 'bg-lent-tint text-lent', legend: 'monthLegendOnTime' },
  late: { box: 'bg-late-tint text-late', legend: 'monthLegendLate' },
  unpaid: { box: 'text-late ring-[1.5px] ring-late ring-inset', legend: 'monthLegendUnpaid' },
  now: { box: 'bg-paper text-ink-soft', legend: 'monthLegendNow' },
} satisfies Record<ReturnType<typeof stateOf>, { box: string; legend: Key }>

/** "29 of 31 months on time", for one loan. */
export function MonthsCount({ loan }: { loan: LentLoan }) {
  const { t } = useI18n()
  const states = duesOf(loan, useBook().book.today).map(stateOf)
  const count = (state: ReturnType<typeof stateOf>) => states.filter((s) => s === state).length
  const total = states.length - count('now')
  return total > 0 && t('monthsOnTime', { done: count('onTime'), total })
}

/** One loan's months, a year to a row. A tick, a number of days or a cross says how each was paid, and so do words. */
export function DueMonths({ loan }: { loan: LentLoan }) {
  const { t, day, month, span } = useI18n()
  const dues = duesOf(loan, useBook().book.today)
  if (dues.length === 0) return <p className="text-ink-soft">{t('monthsNone')}</p>
  const mark = (state: ReturnType<typeof stateOf>, days: number) =>
    state === 'onTime' ? <Check size={15} strokeWidth={2.5} /> : state === 'unpaid' ? <X size={15} strokeWidth={2.5} /> : state === 'now' ? <Clock size={14} /> : `+${days}`
  const words = (due: Due) => {
    const values = { month: month(due.date.slice(0, 7), 'long'), date: due.paidOn ? day(due.paidOn) : '', time: span(due.daysLate, 'day') }
    return t(({ onTime: 'monthOnTime', late: 'monthLate', unpaid: 'monthUnpaid', now: 'monthNow' } as const)[stateOf(due)], values)
  }
  const shown = new Set(dues.map(stateOf))
  const years = [...Map.groupBy(dues, (due) => due.date.slice(0, 4))]
  const place = years.length > 1 ? '@xl:col-start-(--month)' : '' // one month under the same month of another year
  return (
    <div className="@container grid gap-4">
      {years.map(([year, list]) => (
        <div key={year} className="grid gap-1.5 @xl:grid-cols-[2.75rem_1fr] @xl:items-center">
          <span aria-hidden className="text-sm font-medium text-ink-soft tabular-nums">{year}</span>
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(2.6rem,1fr))] gap-1.5 @xl:grid-cols-12">
            {list.map((due) => (
              <li key={due.date} style={{ '--month': Number(due.date.slice(5, 7)) } as CSSProperties} className={`grid h-12 content-center justify-items-center gap-0.5 overflow-hidden rounded-md text-xs ${place} ${looks[stateOf(due)].box}`}>
                <span className="sr-only">{words(due)}</span>
                <span aria-hidden className="max-w-full truncate">{month(due.date.slice(0, 7), 'short')}</span>
                <span aria-hidden className="grid h-4 place-items-center font-semibold tabular-nums">{mark(stateOf(due), due.daysLate)}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <ul aria-hidden className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft">
        {(Object.keys(looks) as (keyof typeof looks)[]).filter((state) => shown.has(state)).map((state) => (
          <li key={state} className="flex items-center gap-2">
            <span className={`grid h-6 min-w-6 shrink-0 place-items-center rounded-md px-1 text-xs font-semibold ${looks[state].box}`}>{mark(state, 9)}</span>
            <span className="optical">{t(looks[state].legend)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
