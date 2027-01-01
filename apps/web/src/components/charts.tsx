'use client'
import { useI18n } from '@/i18n'
import type { MonthPoint } from '@/lib/book'
import { formatCount, formatPaise, shortAmount, shortCount } from '@/lib/money'

type Series = { key: 'collected' | 'paid' | 'lent' | 'owed'; side: 'lent' | 'owe'; name: string }

/** The next round number that keeps the tallest value on the chart: 1, 2, 4, 6, 8 or 10 of its power of ten. */
function ceiling(max: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(max, 1)))
  return [1, 2, 4, 6, 8, 10].find((step) => step * power >= max)! * power
}

/** Two series by month on one axis, as columns for amounts within a month or lines for a running balance. */
export function MonthChart({ title, points, series, shape, years }: { title: string; points: MonthPoint[]; series: [Series, Series]; shape: 'columns' | 'lines'; years?: boolean }) {
  const { t, month } = useI18n()
  const top = ceiling(Math.max(...points.flatMap((p) => series.map((s) => p[s.key])), 100_00))
  const percent = (value: number) => (value / top) * 100
  const centre = (i: number) => ((i + 0.5) / points.length) * 100
  return (
    <figure className="panel grid min-w-0 content-start gap-5">
      <figcaption className="grid gap-2">
        <h2 className="panel-title">{title}</h2>
        <span className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
          {series.map((s) => <span key={s.key} data-side={s.side} className="flex items-center gap-2"><span aria-hidden className={`bg-mark ${shape === 'columns' ? 'size-2.5 rounded-[3px]' : 'h-0.5 w-4 rounded-full'}`} />{s.name}</span>)}
        </span>
      </figcaption>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-xs text-ink-soft">
        <div aria-hidden className="relative w-10 text-right tabular-nums">
          {[0, 50, 100].map((p) => <span key={p} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${p}%` }}>{shortAmount((top * p) / 100)}</span>)}
        </div>
        <div className="relative h-48">
          {[0, 50, 100].map((p) => <span key={p} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${p}%` }} />)}
          {shape === 'lines' && (
            <>
              <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                {series.map((s) => <polyline key={s.key} data-side={s.side} points={points.map((p, i) => `${centre(i)},${100 - percent(p[s.key])}`).join(' ')} fill="none" className="stroke-mark" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
              </svg>
              {series.map((s) => <span key={s.key} aria-hidden data-side={s.side} className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-mark ring-2 ring-surface" style={{ left: `${centre(points.length - 1)}%`, bottom: `${percent(points.at(-1)![s.key])}%` }} />)}
            </>
          )}
          <div className="absolute inset-0 flex">
            {points.map((p, i) => (
              <div key={p.month} tabIndex={0} role="img" aria-label={`${month(p.month, 'long')}: ${series.map((s) => `${s.name} ${formatPaise(p[s.key])}`).join(', ')}`} className="group relative flex h-full flex-1 @max-sm:static items-end justify-center gap-0.5 rounded-sm hover:bg-ink/4 focus-visible:outline-offset-0">
                {shape === 'columns' && series.map((s) => <span key={s.key} data-side={s.side} className="w-[30%] max-w-3.5 rounded-t bg-mark" style={{ height: `${percent(p[s.key])}%`, minHeight: p[s.key] > 0 ? 2 : 0 }} />)}
                <span className={`pointer-events-none invisible absolute bottom-full z-10 mb-1 grid gap-1 rounded-control bg-vault px-3 py-2 text-sm text-white shadow-lg ring-1 ring-white/10 @max-sm:inset-x-0 @max-sm:translate-x-0 @sm:w-max group-hover:visible group-focus-visible:visible ${i < points.length / 3 ? 'left-0' : i >= (points.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}>
                  <span className="text-white/75">{month(p.month, 'long')}</span>
                  {series.map((s) => <span key={s.key} className="flex flex-wrap items-center gap-x-2"><span className={`h-0.5 w-3 rounded-full ${s.side === 'lent' ? 'bg-lent-mark' : 'bg-[#ef8ba2]'}`} /><strong className="font-semibold tabular-nums">{formatPaise(p[s.key])}</strong> {s.name}</span>)}
                </span>
              </div>
            ))}
          </div>
        </div>
        <span />
        <div aria-hidden className="flex pt-2">{points.map((p, i) => <span key={p.month} className={`flex min-w-0 flex-1 whitespace-nowrap ${years && i === points.length - 1 ? 'justify-end' : 'justify-center'} ${points.length > 6 && (points.length - 1 - i) % (years ? 4 : 2) !== 0 ? (years ? 'invisible' : '@max-sm:invisible') : ''}`}>{month(p.month, years ? 'brief' : 'short')}</span>)}</div>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">{t('seeNumbers')}</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-line text-left text-ink-soft"><th className="py-2 font-medium">{t('month')}</th>{series.map((s) => <th key={s.key} className="py-2 text-right font-medium">{s.name}</th>)}</tr></thead>
            <tbody>{points.map((p) => <tr key={p.month} className="border-b border-line last:border-0"><th scope="row" className="py-2 text-left font-normal">{month(p.month, 'long')}</th>{series.map((s) => <td key={s.key} className="py-2 text-right tabular-nums">{formatPaise(p[s.key])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

/** One count for each day, as columns. Pointing at a day shows it; the table below has all of them. */
export function DayChart({ title, days }: { title: string; days: { day: string; count: number }[] }) {
  const { t, day } = useI18n()
  const top = ceiling(Math.max(...days.map(({ count }) => count), 2)) // so that the middle line is a whole number too
  return (
    <figure className="panel grid min-w-0 content-start gap-5">
      <figcaption><h2 className="panel-title">{title}</h2></figcaption>
      <div aria-hidden className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-xs text-ink-soft">
        <div className="relative w-8 text-right tabular-nums">
          {[0, 50, 100].map((p) => <span key={p} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${p}%` }}>{shortCount((top * p) / 100)}</span>)}
        </div>
        <div className="relative h-36">
          {[0, 50, 100].map((p) => <span key={p} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${p}%` }} />)}
          <div className="absolute inset-0 flex">
            {days.map((one, i) => (
              <div key={one.day} className="group relative flex h-full flex-1 items-end justify-center rounded-sm hover:bg-ink/4">
                <span className="w-[65%] max-w-3.5 rounded-t bg-mark" style={{ height: `${(one.count / top) * 100}%`, minHeight: one.count > 0 ? 2 : 0 }} />
                <span className={`pointer-events-none invisible absolute bottom-full z-10 mb-1 grid w-max gap-1 rounded-control bg-vault px-3 py-2 text-sm text-white shadow-lg ring-1 ring-white/10 group-hover:visible ${i < days.length / 2 ? 'left-0' : 'right-0'}`}>
                  <span className="text-white/75">{day(one.day)}</span><strong className="font-semibold tabular-nums">{formatCount(one.count)}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
        <span />
        <div className="flex justify-between pt-2"><span>{day(days[0]!.day)}</span><span>{day(days.at(-1)!.day)}</span></div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">{t('seeNumbers')}</summary>
        <table className="mt-3 w-full">
          <caption className="sr-only">{title}</caption>
          <thead><tr className="border-b border-line text-left text-ink-soft"><th className="py-2 font-medium">{t('dayColumn')}</th><th className="py-2 text-right font-medium">{t('countColumn')}</th></tr></thead>
          <tbody>{days.toReversed().map((one) => <tr key={one.day} className="border-b border-line last:border-0"><th scope="row" className="py-2 text-left font-normal">{day(one.day)}</th><td className="py-2 text-right tabular-nums">{formatCount(one.count)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  )
}
