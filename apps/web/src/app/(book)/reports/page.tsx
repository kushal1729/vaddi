'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useBook } from '@/components/book-provider'
import { Engraving } from '@/components/brand'
import { MonthChart } from '@/components/charts'
import { ExcelButton } from '@/components/download-records'
import { Facts, Heading } from '@/components/parts'
import { Figures, Letterhead, PrintButton, Statement } from '@/components/statement'
import { useI18n } from '@/i18n'
import { formatPaise } from '@/lib/money'
import { financialStart, yearReport, yearsOf } from '@/lib/report'

/** A year of the whole book, or with ?loan= or ?bank= a statement of one loan. */
export default function Reports() {
  const params = useSearchParams()
  const loan = params.get('loan')
  const bank = params.get('bank')
  if (loan) return <Statement side="lent" id={loan} />
  if (bank) return <Statement side="owe" id={bank} />
  return <YearPage />
}

type Line = { id: string; name: string; detail?: string; href?: string; values: number[] }
type Table = { title: string; head: string[]; lines: Line[]; totals: number[] }

function YearPage() {
  const { t, day, month } = useI18n()
  const { owner, book } = useBook()
  const router = useRouter()
  const params = useSearchParams()
  if (book.lent.length + book.bank.length === 0) return <Heading title={t('reports')} detail={t('noHistory')} />

  const start = financialStart(book.lender?.country)
  const byCalendar = !start || params.get('by') === 'calendar'
  const years = yearsOf(book, byCalendar ? undefined : start)
  const year = years.find((one) => one.from.startsWith(`${params.get('year')}-`)) ?? years[0]!
  const hrefOf = (from: string, calendar: boolean) => `/reports?year=${from.slice(0, 4)}${start && calendar ? '&by=calendar' : ''}`

  const { to, lent, bank, months, totals } = yearReport(book, year)
  const dates = t(to < year.to ? 'reportSoFar' : 'reportDates', { from: day(year.from), to: day(to) })
  const left = totals.lent.interest - totals.bank.interest
  const wholeMonths = year.from.endsWith('-01') // a tax year from 6 April has months of its own, which the chart cannot name
  const joined = lent.some(({ loan }) => loan.compounding === 'yearly')
  const tables: Table[] = [
    {
      title: t('reportMonths'),
      head: [t('month'), t('vaddiCollected'), t('bankInterestPaid'), t('reportLeft'), t('reportGiven'), t('reportReturned'), t('reportBorrowed'), t('reportRepaid')],
      lines: months.map(({ from, lent: l, bank: b }) => ({ id: from, name: wholeMonths ? month(from.slice(0, 7), 'long') : t('statementFrom', { date: day(from) }), values: [l.interest, b.interest, l.interest - b.interest, l.given, l.returned, b.given, b.returned] })),
      totals: [totals.lent.interest, totals.bank.interest, left, totals.lent.given, totals.lent.returned, totals.bank.given, totals.bank.returned],
    },
    {
      title: t('reportByLoan'),
      head: [t('reportLoan'), t('whatVaddi'), t('reportGiven'), t('reportReturned'), t('reportLetGo'), t('reportPrincipalAt', { date: day(to) })],
      lines: lent.toSorted((a, b) => a.loan.number - b.loan.number).map(({ loan, figures: f }) => ({
        id: loan.id, name: loan.borrower.name, detail: loan.number ? t('loanNumber', { number: loan.number }) : t('loanNumberNew'), href: `/reports?loan=${loan.id}`,
        values: [f.interest, f.given, f.returned, f.letGo, f.left],
      })),
      totals: [totals.lent.interest, totals.lent.given, totals.lent.returned, totals.lent.letGo, totals.lent.left],
    },
    {
      title: t('reportByBank'),
      head: [t('bankName'), t('whatInterest'), t('reportBorrowed'), t('reportRepaid'), t('reportPrincipalAt', { date: day(to) })],
      lines: bank.map(({ loan, figures: f }) => ({ id: loan.id, name: loan.bank_name, detail: t('statementFrom', { date: day(loan.start_date) }), href: `/reports?bank=${loan.id}`, values: [f.interest, f.given, f.returned, f.left] })),
      totals: [totals.bank.interest, totals.bank.given, totals.bank.returned, totals.bank.left],
    },
  ].filter((table) => table.lines.length > 0)
  const notes = [t('reportActual'), joined && t('reportJoined'), bank.length > 0 && t('estimateNote'), t('reportAdviser')].filter(Boolean)

  const plain = (paise: number) => (paise / 100).toFixed(2)
  const sheet = () => [
    [t('reportFor', { year: year.name }), book.lender?.business || owner.name], [t('fromDate'), year.from], [t('calcTo'), to],
    ...tables.flatMap(({ title, head, lines, totals }) => [
      [], [title], head,
      ...lines.map(({ name, detail, values }) => [detail ? t('numberAnd', { number: detail, rest: name }) : name, ...values.map(plain)]),
      [t('reportTotal'), ...totals.map(plain)],
    ]),
    [], ...notes.map((note) => [String(note)]),
  ]
  const segment = 'flex min-h-9 items-center rounded-md px-4 optical font-medium text-ink-soft transition-colors hover:text-ink aria-[current=true]:bg-ink aria-[current=true]:text-surface'
  return (
    <>
      <div className="grid gap-6 print:hidden">
        <Heading title={t('reports')} detail={dates}>
          <ExcelButton label={t('reportExcel')} name={`vaddi-${year.from}-${to}`} rows={sheet} />
          <PrintButton name={t('reportFor', { year: year.name })} />
        </Heading>
        <div className="flex flex-wrap items-center gap-4">
          <label className="field w-44"><span className="sr-only">{t('reportYear')}</span>
            <select value={year.from} onChange={(e) => router.replace(hrefOf(e.target.value, byCalendar), { scroll: false })}>{years.map((one) => <option key={one.from} value={one.from}>{one.name}</option>)}</select>
          </label>
          {start && (
            <nav aria-label={t('reportYear')} className="flex rounded-control bg-surface p-1 ring-1 ring-line">
              <Link replace scroll={false} href={hrefOf(year.from, false)} aria-current={byCalendar ? undefined : 'true'} className={segment}>{t('reportFinancial')}</Link>
              <Link replace scroll={false} href={hrefOf(year.from, true)} aria-current={byCalendar ? 'true' : undefined} className={segment}>{t('reportCalendar')}</Link>
            </nav>
          )}
        </div>
      </div>
      <div className="hidden print:block"><Letterhead t={t} title={t('reportFor', { year: year.name })}><p>{dates}</p></Letterhead></div>

      <section aria-labelledby="left" className="vault whole relative overflow-hidden rounded-sheet bg-vault text-white">
        <Engraving className="absolute -top-52 -right-56 w-[36rem] text-gold/30 sm:-right-44" />
        <div className="relative p-6 @2xl:p-8 @4xl:p-10 print:p-0 print:pb-5">
          <h2 id="left" className="font-medium text-white/75">{t(left < 0 ? 'reportBelow' : 'reportKept')}</h2>
          <p className="figure mt-2 text-[clamp(2rem,11vw,3.75rem)] leading-none text-gold print:text-3xl">{formatPaise(Math.abs(left))}</p>
        </div>
        <dl className="relative grid border-t border-white/12 bg-vault/60 @3xl:grid-cols-3 @3xl:divide-x @3xl:divide-white/12 print:grid-cols-3">
          {[
            { label: t('vaddiCollected'), value: totals.lent.interest },
            { label: t('bankInterestPaid'), value: totals.bank.interest },
            { label: t('reportLetGo'), value: totals.lent.letGo, detail: totals.lent.letGo > 0 && t('reportLetGoLine', { principal: formatPaise(totals.lent.letGoPrincipal) }) },
          ].map(({ label, value, detail }) => (
            <div key={label} className="px-6 py-5 @max-3xl:border-b @max-3xl:border-white/12 @max-3xl:last:border-0 @4xl:px-10 print:py-3">
              <dt className="text-sm text-white/75">{label}</dt>
              <dd className="figure mt-1 text-2xl">{formatPaise(value)}</dd>
              {detail && <dd className="mt-1 text-sm text-white/65">{detail}</dd>}
            </div>
          ))}
        </dl>
      </section>

      <div className={`grid gap-6 ${wholeMonths ? '@4xl:grid-cols-[1.25fr_1fr]' : ''}`}>
        {wholeMonths && (
          <div className="grid print:hidden">
            <MonthChart title={t('interestByMonth')} shape="columns" points={months.map(({ from, lent: l, bank: b }) => ({ month: from.slice(0, 7), collected: l.interest, paid: b.interest, lent: 0, owed: 0 }))} series={[{ key: 'collected', side: 'lent', name: t('vaddiCollected') }, { key: 'paid', side: 'owe', name: t('bankInterestPaid') }]} />
          </div>
        )}
        <section aria-labelledby="moved" className="panel whole grid content-start gap-5">
          <h2 id="moved" className="panel-title">{t('whatPrincipalOnly')}</h2>
          <div className="grid gap-6 @lg:grid-cols-2 @lg:gap-10">
            {([['lent', 'reportGiven', 'reportReturned', 'reportStillOut', totals.lent], ['owe', 'reportBorrowed', 'reportRepaid', 'reportStillOwed', totals.bank]] as const).map(([side, given, returned, still, f]) => (
              <div key={side} data-side={side} className="grid content-start gap-3">
                <h3 className="flex items-center gap-2 font-medium"><span aria-hidden className="size-2.5 rounded-[3px] bg-mark print:hidden" /><span className="optical">{t(side)}</span></h3>
                <Facts rows={[[t(given), formatPaise(f.given)], [t(returned), formatPaise(f.returned)], [t(still), formatPaise(f.left)]]} />
              </div>
            ))}
          </div>
        </section>
      </div>

      {tables.map(({ title, head, lines, totals }) => (
        <section key={title} aria-label={title} className="panel grid gap-4">
          <h2 className="panel-title">{title}</h2>
          <Figures label={title} head={head} rows={[
            ...lines.map(({ id, name, detail, href, values }) => ({
              id,
              cells: [
                <span key="name" className="min-w-0 wrap-anywhere">{href ? <Link href={href} className="link">{name}</Link> : name}{detail && <span className="block text-sm font-normal text-ink-soft">{detail}</span>}</span>,
                ...values.map((value) => (value ? formatPaise(value) : '')),
              ],
            })),
            { id: 'total', total: true, cells: [t('reportTotal'), ...totals.map(formatPaise)] },
          ]} />
        </section>
      ))}

      <section aria-labelledby="notes" className="whole grid gap-2 px-1 text-sm text-ink-soft print:px-0">
        <h2 id="notes" className="font-medium text-ink">{t('reportNotes')}</h2>
        {notes.map((note) => <p key={String(note)} className="max-w-3xl">{note}</p>)}
        <p className="hidden print:block">{t('statementMade', { date: day(book.today) })}</p>
      </section>
    </>
  )
}
