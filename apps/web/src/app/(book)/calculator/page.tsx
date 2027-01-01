'use client'
import { addMonths, LARGEST, monthlyInterest, type BrokenMonth } from '@vaddi/engine'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useBook } from '@/components/book-provider'
import { Engraving } from '@/components/brand'
import { Choices, Heading } from '@/components/parts'
import { timeText } from '@/components/statement'
import { useI18n } from '@/i18n'
import { formatPaise, parseRupees, plainAmount } from '@/lib/money'
import { LAST_DAY } from '@/lib/place'
import { instalments, interestBetween, keptEachMonth, readRate, writeRate, type RateKind } from './sums'

const example = () => plainAmount(1_00_000_00)
const MOST = 1e15 // whole paise stay exact up to here

export default function Calculator() {
  const { t } = useI18n()
  return (
    <>
      <Heading title={t('calculator')} detail={t('whatIfHint')} />
      <Between />
      <Rates />
      <Instalments />
    </>
  )
}

function Between() {
  const { t, span, day } = useI18n()
  const { today, lender } = useBook().book
  const [sum, setSum] = useState({
    amount: example(), kind: 'vaddi' as RateKind, rate: '2', from: addMonths(today, -14), to: today,
    joins: 'staysSimple' as 'staysSimple' | 'joinsYearly', broken: (lender?.broken_month ?? 'days') as BrokenMonth,
  })
  const set = (change: Partial<typeof sum>) => setSum({ ...sum, ...change })
  const principal = parseRupees(sum.amount)
  const annualBps = readRate(sum.kind, sum.rate)
  const isDate = (date: string) => date.length === 10 && date >= '1900' // a year is typed one digit at a time

  function answer(): Result {
    if (!principal) return t('enterAmount')
    if (annualBps === null) return t(sum.kind === 'vaddi' ? 'enterVaddi' : 'enterRate')
    if (!isDate(sum.from) || !isDate(sum.to)) return t('calcFill')
    if (sum.to <= sum.from) return t('dateAfter', { date: day(sum.from) })
    if (sum.to > addMonths(sum.from, 1200)) return t('calcTooBig')
    const { months, days, interest, total } = interestBetween({ principal, annualBps, from: sum.from, to: sum.to, yearly: sum.joins === 'joinsYearly', broken: sum.broken })
    if (total > (sum.joins === 'joinsYearly' ? LARGEST : MOST)) return t('calcTooBig')
    return [{ label: t('whatInterest'), value: formatPaise(interest), detail: timeText({ t, span }, { months, days }) }, { label: t('calcTotalBack'), value: formatPaise(total) }]
  }
  return (
    <Tool title={t('calcInterest')} result={answer()}>
      <Box money label={t('calcAmount')} value={sum.amount} onChange={(amount) => set({ amount })} wrong={!principal} />
      <div className="grid items-end gap-4 @md:grid-cols-2">
        <Choices name="kind" legend="calcRateAs" options={['vaddi', 'yearly'] as const} value={sum.kind} onChange={(kind) => set({ kind, rate: annualBps === null ? '' : writeRate(kind, annualBps) })} show={(kind) => <span className="optical">{t(kind === 'vaddi' ? 'calcAsVaddi' : 'calcAsYearly')}</span>} />
        <Box label={t(sum.kind === 'vaddi' ? 'vaddiRate' : 'yearlyRate')} value={sum.rate} onChange={(rate) => set({ rate })} wrong={annualBps === null} />
      </div>
      <div className="grid gap-4 @md:grid-cols-2">
        <label className="field">{t('fromDate')}<input type="date" value={sum.from} max={LAST_DAY} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field">{t('calcTo')}<input type="date" value={sum.to} min={sum.from} max={LAST_DAY} aria-invalid={isDate(sum.to) && sum.to <= sum.from} onChange={(e) => set({ to: e.target.value })} /></label>
      </div>
      <Choices name="joins" legend="unpaidVaddi" options={['staysSimple', 'joinsYearly'] as const} value={sum.joins} onChange={(joins) => set({ joins })} show={(joins) => <span className="optical">{t(joins)}</span>} />
      <Choices name="broken" legend="calcBroken" options={['days', 'half', 'full'] as const} value={sum.broken} onChange={(broken) => set({ broken })} show={(broken) => <span className="optical">{t(({ days: 'brokenDays', half: 'brokenHalf', full: 'brokenFull' } as const)[broken])}</span>} />
    </Tool>
  )
}

function Rates() {
  const { t } = useI18n()
  const [sum, setSum] = useState({ kind: 'vaddi' as RateKind, rate: '2', bank: '10.5', amount: example() }) // the box typed in last decides the other
  const set = (change: Partial<typeof sum>) => setSum({ ...sum, ...change })
  const lend = readRate(sum.kind, sum.rate)
  const borrow = readRate('yearly', sum.bank)
  const principal = parseRupees(sum.amount)
  const box = (kind: RateKind) => (
    <Box label={t(kind === 'vaddi' ? 'vaddiRate' : 'yearlyRate')} value={kind === sum.kind ? sum.rate : lend === null ? '' : writeRate(kind, lend)} onChange={(rate) => set({ kind, rate })} wrong={kind === sum.kind && lend === null} />
  )

  function answer(): Result {
    if (lend === null) return t(sum.kind === 'vaddi' ? 'enterVaddi' : 'enterRate')
    if (borrow === null) return t('enterRate')
    if (!principal) return t('enterAmount')
    const kept = keptEachMonth(principal, lend, borrow)
    return [
      { label: t(kept < 0 ? 'calcLose' : 'calcKeep'), value: formatPaise(Math.abs(kept)), detail: t('calcKeepLine', { amount: formatPaise(principal), bank: borrow / 100, vaddi: formatPaise(lend / 12) }) },
      { label: t('vaddiEachMonth'), value: formatPaise(monthlyInterest(principal, lend)) },
      { label: t('calcBankEachMonth'), value: formatPaise(monthlyInterest(principal, borrow)) },
    ]
  }
  return (
    <Tool title={t('calcRates')} hint={t('calcRatesHint')} result={answer()}>
      <div className="grid items-end gap-4 @md:grid-cols-2">{box('vaddi')}{box('yearly')}</div>
      <div className="grid items-end gap-4 border-t border-line pt-5 @md:grid-cols-2">
        <Box label={t('calcBankRate')} value={sum.bank} onChange={(bank) => set({ bank })} wrong={borrow === null} />
        <Box label={t('calcAmount')} value={sum.amount} onChange={(amount) => set({ amount })} wrong={!principal} />
      </div>
    </Tool>
  )
}

function Instalments() {
  const { t } = useI18n()
  const [sum, setSum] = useState({ amount: plainAmount(5_00_000_00), rate: '10.5', months: '60' })
  const set = (change: Partial<typeof sum>) => setSum({ ...sum, ...change })
  const principal = parseRupees(sum.amount)
  const annualBps = readRate('yearly', sum.rate)
  const months = (parseRupees(sum.months) ?? 0) / 100
  const badMonths = !Number.isInteger(months) || months < 1 || months > 600

  function answer(): Result {
    if (!principal) return t('enterAmount')
    if (annualBps === null) return t('enterRate')
    if (badMonths) return t('calcEnterMonths')
    const { emi, interest, total } = instalments(principal, annualBps, months)
    if (total > MOST) return t('calcTooBig')
    return [{ label: t('calcEachMonth'), value: formatPaise(emi) }, { label: t('calcTotalInterest'), value: formatPaise(interest) }, { label: t('calcTotalPaid'), value: formatPaise(total) }]
  }
  return (
    <Tool title={t('calcEmi')} result={answer()}>
      <Box money label={t('calcAmount')} value={sum.amount} onChange={(amount) => set({ amount })} wrong={!principal} />
      <div className="grid items-end gap-4 @md:grid-cols-2">
        <Box label={t('yearlyRate')} value={sum.rate} onChange={(rate) => set({ rate })} wrong={annualBps === null} />
        <Box label={t('calcMonths')} value={sum.months} onChange={(count) => set({ months: count })} wrong={badMonths} />
      </div>
    </Tool>
  )
}

function Box({ label, value, onChange, wrong, money }: { label: string; value: string; onChange: (value: string) => void; wrong: boolean; money?: boolean }) {
  return <label className={`field ${money ? 'money' : ''}`}>{label}<input inputMode="decimal" autoComplete="off" maxLength={20} value={value} aria-invalid={wrong} onChange={(e) => onChange(e.target.value)} /></label>
}

/** The answer first and what goes with it after, or what is still missing. */
type Result = string | { label: string; value: string; detail?: string }[]

/** One sum: its boxes, and the answer that follows them as they are typed in. */
function Tool({ title, hint, result, children }: { title: string; hint?: string; result: Result; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="panel grid gap-6 @3xl:grid-cols-[1.35fr_1fr] @3xl:gap-8">
      <div className="grid content-start gap-5">
        <div><h2 id={id} className="panel-title">{title}</h2>{hint && <p className="hint">{hint}</p>}</div>
        {children}
      </div>
      <div className="vault relative grid min-h-44 overflow-hidden rounded-panel bg-vault p-6 text-white @3xl:content-center">
        <Engraving className="absolute -right-52 -bottom-56 w-[30rem] text-gold/25" />
        {typeof result === 'string' ? <p className="relative self-center text-white/75">{result}</p> : (
          <dl className="relative grid gap-5">
            {result.map(({ label, value, detail }, i) => (
              <div key={label} className={i === 1 ? 'border-t border-white/12 pt-5' : ''}>
                <dt className={i ? 'text-sm text-white/75' : 'font-medium text-white/75'}>{label}</dt>
                <dd className={`figure mt-1 ${i ? 'text-xl' : 'text-[clamp(1.75rem,9vw,2.5rem)] leading-tight text-gold'}`}>{value}</dd>
                {detail && <dd className="mt-1 leading-snug text-white/75">{detail}</dd>}
              </div>
            ))}
          </dl>
        )}
      </div>
      <Spoken text={typeof result === 'string' ? result : result.map(({ label, value }) => `${label}: ${value}`).join('. ')} />
    </section>
  )
}

/** Tells a screen reader the answer once the typing stops, not at every key. */
function Spoken({ text }: { text: string }) {
  const [said, setSaid] = useState('')
  const untouched = useRef<string | null>(text)
  useEffect(() => {
    if (untouched.current === text) return
    untouched.current = null
    const timer = setTimeout(() => setSaid(text), 900)
    return () => clearTimeout(timer)
  }, [text])
  return <p role="status" className="sr-only">{said}</p>
}
