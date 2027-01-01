'use client'
import { addMonths, type BrokenMonth } from '@vaddi/engine'
import { Printer } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { languages, useI18n, type Key, type Lang, type Values } from '@/i18n'
import { formatDay, formatSpan, isLanguage, translate } from '@/i18n/all'
import { lineKind } from '@/lib/book'
import { formatPaise } from '@/lib/money'
import { owedOn, statementOf, timeBetween } from '@/lib/report'
import { useBook } from './book-provider'
import { Facts, Heading, loanHref, modes, useFirst, type Loan, type Mode, type Side } from './parts'
import './statement.css'

/** Words and dates in one language, whatever the app itself is set to. */
const inLanguage = (lang: Lang) => ({
  t: (key: Key, values?: Values) => translate(lang, key, values),
  day: (date: string) => formatDay(lang, date),
  span: (count: number, unit: 'day' | 'month') => formatSpan(lang, count, unit),
})
type Words = ReturnType<typeof inLanguage>

/** "14 months and 10 days", without the part that is nothing. */
export const timeText = ({ t, span }: Pick<Words, 't' | 'span'>, { months, days }: { months: number; days: number }) =>
  !months ? span(days, 'day') : !days ? span(months, 'month') : t('calcTime', { months: span(months, 'month'), days: span(days, 'day') })

/** Opens the browser's print window, which can also save a PDF. The PDF is named after the page, so the page takes the name meanwhile. */
export function PrintButton({ name }: { name: string }) {
  const { t } = useI18n()
  function print() {
    const before = document.title
    document.title = name
    window.addEventListener('afterprint', () => { document.title = before }, { once: true })
    window.print()
  }
  return <button type="button" className="button" onClick={print}><Printer aria-hidden size={18} />{t('reportPrint')}</button>
}

/** Who a page is from, the way a letter begins, and what it is. */
export function Letterhead({ t, title, children }: { t: Words['t']; title: string; children?: ReactNode }) {
  const { owner, book: { lender } } = useBook()
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5 border-b-2 border-gold pb-5">
      <div className="max-w-md min-w-0 break-words">
        <p className="text-2xl leading-tight font-semibold">{lender?.business || owner.name}</p>
        {lender?.business && owner.name && <p className="font-medium">{owner.name}</p>}
        {lender?.address && <p className="mt-1 text-ink-soft">{lender.address}</p>}
        {lender?.phone && <p className="text-ink-soft">{lender.phone}</p>}
        {lender?.licence_no && <p className="text-ink-soft">{t('msgLicence', { number: lender.licence_no })}</p>}
      </div>
      <div className="@xl:text-right">
        <h2 className="text-xl leading-tight font-semibold">{title}</h2>
        <div className="mt-1 text-ink-soft">{children}</div>
      </div>
    </header>
  )
}

type Row = { id: string; cells: ReactNode[]; total?: boolean }
/** Figures in columns, the first `words` of them text. Without room for the columns, each row is a short list that leaves out its empty cells. */
export function Figures({ label, head, rows, words = 1 }: { label: string; head: string[]; rows: Row[]; words?: number }) {
  const many = head.length > 6
  const [first, more] = useFirst(rows.filter((row) => !row.total), 100, true)
  const drawn = [...first, ...rows.filter((row) => row.total)]
  return (
    <>
      <div className={`overflow-x-auto print:block print:overflow-visible ${many ? '@max-[50rem]:hidden' : '@max-xl:hidden'}`}>
        <table aria-label={label} className="figures">
          <thead><tr>{head.map((name, i) => <th key={i} scope="col" className={i < words ? '' : 'number'}>{name}</th>)}</tr></thead>
          <tbody>
            {drawn.map(({ id, cells, total }) => (
              <tr key={id} className={total ? 'total' : ''}>{cells.map((cell, i) => (i ? <td key={i} className={i < words ? '' : 'number'}>{cell}</td> : <th key={i} scope="row">{cell}</th>))}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label={label} className={`divide-y divide-line print:hidden ${many ? '@[50rem]:hidden' : '@xl:hidden'}`}>
        {drawn.map(({ id, cells }) => (
          <li key={id} className="py-3.5 first:pt-0 last:pb-0">
            <div className="flex justify-between gap-4 font-semibold">{cells[0]}{!cells.slice(1).some(Boolean) && <span className="amount text-ink-soft">{formatPaise(0)}</span>}</div>
            {cells.slice(1, words).map((cell, i) => cell && <div key={i} className="text-sm">{cell}</div>)}
            <dl className="mt-1 grid gap-1 text-sm">
              {cells.map((cell, i) => i >= words && cell && <div key={i} className="flex justify-between gap-4"><dt className="text-ink-soft">{head[i]}</dt><dd className="amount">{cell}</dd></div>)}
            </dl>
          </li>
        ))}
      </ul>
      {more}
    </>
  )
}

const kinds: Record<string, Key> = { gold: 'gold', home: 'homeLoan', personal: 'personal', other: 'otherLoan' }
const repayments: Record<string, Key> = { emi: 'byEmi', interest: 'byInterest', bullet: 'byBullet' }
const brokenWords: Record<BrokenMonth, Key> = { days: 'statementByDays', half: 'statementByHalf', full: 'statementByFull' }

/** One loan on a sheet of paper: its terms, every entry, and what is owed on a day. */
export function Statement({ side, id }: { side: Side; id: string }) {
  const { t } = useI18n()
  const { lent, bank } = useBook().book
  const loan = side === 'lent' ? lent.find((l) => l.id === id) : bank.find((b) => b.id === id)
  if (!loan) return <Heading title={t('loanNotFound')} back={{ href: '/reports', label: t('reports') }} />
  return <LoanStatement key={id} side={side} loan={loan} />
}

function LoanStatement({ side, loan }: { side: Side; loan: Loan }) {
  const app = useI18n()
  const { book, owner } = useBook()
  const lent = 'borrower' in loan ? loan : null
  const bank = 'borrower' in loan ? null : loan
  const name = lent ? lent.borrower.name : bank!.bank_name
  const theirs = lent?.borrower.language
  const [lang, setLang] = useState<Lang>(theirs && isLanguage(theirs) ? theirs : app.lang) // the borrower reads this page
  const now = book.today > loan.start_date ? book.today : loan.start_date
  const [typed, setTyped] = useState(now)
  const last = addMonths(now, 120)
  const wrong = typed.length !== 10 || typed < loan.start_date || typed > last
  const asOf = wrong ? now : typed

  const words = inLanguage(lang)
  const { t, day } = words
  const interest = t(lent ? 'whatVaddi' : 'whatInterest')
  const rate = (bps: number) => (lent ? t('statementVaddi', { rate: formatPaise(bps / 12), percent: bps / 100 }) : t('statementPercent', { percent: bps / 100 }))
  const changes = loan.changes.filter((change) => change.changed_on <= asOf).sort((a, b) => a.changed_on.localeCompare(b.changed_on))
  const number = lent && (lent.number ? t('loanNumber', { number: lent.number }) : t('loanNumberNew'))

  const entries = statementOf(loan, asOf)
  const counted = entries.flatMap(({ line }) => (line && line.reversed === undefined ? line : []))
  const amount = (value: number) => (value > 0 ? formatPaise(value) : '')
  const paidIn = (part: 'interest' | 'principal') => counted.reduce((sum, line) => sum + line[part], 0)
  const emisPaid = bank?.emi_paise ? Math.floor(counted.reduce((sum, line) => sum + (line.isEmi ? line.interest + line.principal : 0), 0) / bank.emi_paise) : 0
  const rows: Row[] = [
    { id: loan.id, cells: [day(loan.start_date), t(lent ? 'loanGiven' : 'loanTaken'), '', '', formatPaise(loan.principal_paise)] },
    ...entries.map(({ id, date, line, joined, balance }): Row => {
      if (!line) return { id, cells: [day(date), t('statementJoined', { amount: formatPaise(joined) }), '', '', formatPaise(balance)] }
      const what = { interest, emi: t('whatEmi'), principal: t('whatPrincipalOnly'), both: t('whatBoth', { what: interest }) }[lineKind(line)]
      const title = t(lent ? 'received' : 'paid', { what })
      const gone = line.reversed !== undefined
      const struck = (text: string) => (gone && text ? <s className="text-ink-soft">{text}</s> : text)
      const detail = gone ? t('statementReversed') : line.mode && t(modes[line.mode as Mode])
      return { id, cells: [day(date), <span key="what">{struck(title)} {detail && <span className="ml-1.5 text-ink-soft">{detail}</span>}</span>, struck(amount(line.interest)), struck(amount(line.principal)), gone ? '' : formatPaise(balance)] }
    }),
    { id: 'total', total: true, cells: [t('reportTotal'), '', formatPaise(paidIn('interest')), formatPaise(paidIn('principal')), formatPaise(entries.at(-1)?.balance ?? loan.principal_paise)] },
  ]

  const closing = loan.closing && loan.closing.closed_on <= asOf ? loan.closing : null
  // The lender's own custom is for money they lent. A bank counts in its own way.
  const owed = owedOn(loan, asOf, lent ? ((book.lender?.broken_month ?? 'days') as BrokenMonth) : 'days')
  const total = owed.principal + owed.interest

  return (
    <>
      <div className="grid gap-6 print:hidden">
        <Heading title={app.t('statementTitle')} back={{ href: loanHref(side, loan.id), label: name }}><PrintButton name={[name, number, asOf].filter(Boolean).join(', ')} /></Heading>
        <div className="flex flex-wrap gap-5">
          <label className="field min-w-48">{app.t('statementUpTo')}<input type="date" value={typed} min={loan.start_date} max={last} aria-invalid={wrong} aria-describedby={wrong ? 'wrong-date' : undefined} onChange={(e) => setTyped(e.target.value)} /></label>
          <label className="field min-w-48">{app.t('statementLanguage')}
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{Object.entries(languages).map(([code, title]) => <option key={code} value={code} lang={code}>{title}</option>)}</select>
          </label>
          {wrong && <p id="wrong-date" role="alert" className="error basis-full">{app.t('statementDates', { from: app.day(loan.start_date), to: app.day(last) })}</p>}
        </div>
      </div>

      <article lang={lang} aria-label={t('statementTitle')} className="panel grid gap-8 sm:p-10">
        <Letterhead t={t} title={t('statementTitle')}>
          {number && <p>{number}</p>}
          <p>{t('statementTo', { date: day(asOf) })}</p>
        </Letterhead>

        <div className="grid gap-6 @xl:grid-cols-[1fr_1.4fr] @xl:gap-10">
          <div className="min-w-0 break-words">
            <p className="text-ink-soft">{t(lent ? 'borrower' : 'bankName')}</p>
            <p className="mt-0.5 text-xl leading-snug font-semibold">{name}</p>
            {lent?.borrower.place && <p>{lent.borrower.place}</p>}
            {lent?.borrower.phone && <p>{lent.borrower.phone}</p>}
          </div>
          <Facts rows={[
            [t('kind'), bank && t(kinds[bank.kind]!)],
            [t(lent ? 'statementLent' : 'statementBorrowed'), formatPaise(loan.principal_paise)],
            [t(lent ? 'dateGiven' : 'statementTaken'), day(loan.start_date)],
            [t('statementRate'), <span key="rate">{rate(loan.annual_bps)}{changes.map((change) => <span key={change.id} className="block">{t('statementRateFrom', { rate: rate(change.annual_bps), date: day(change.changed_on) })}</span>)}</span>],
            [t('unpaidVaddi'), lent && t(lent.compounding === 'yearly' ? 'joinsYearly' : 'staysSimple')],
            [t('statementRepay'), bank && (bank.repayment === 'emi' ? t('emiLine', { amount: formatPaise(bank.emi_paise!), paid: emisPaid, total: bank.emi_months! }) : t(repayments[bank.repayment]!))],
            [t(lent ? 'statementReturn' : 'endsOn'), loan.ends_on && day(loan.ends_on)],
            [t('statementPledge'), lent?.pledged],
            [t('details'), bank?.notes],
          ]} />
        </div>

        <Figures label={t('ledger')} head={[t('date'), t('details'), interest, t('whatPrincipalOnly'), t('principalLeft')]} rows={rows} words={2} />

        <section aria-labelledby="owed" className="whole grid gap-3 rounded-panel border border-edge p-5">
          {closing || total === 0 ? (
            <p id="owed" className="text-lg font-semibold">{closing ? t(closing.reason === 'written_off' ? 'closedLostLine' : loan.letGo ? 'closedLetGo' : 'closedLine', { date: day(closing.closed_on), amount: formatPaise(loan.letGo) }) : t('nothingLeft')}</p>
          ) : (
            <>
              <h3 id="owed" className="text-lg font-semibold">{t('statementOwed', { date: day(asOf) })}</h3>
              <Facts rows={[
                [t('whatPrincipalOnly'), <span key="p" className="amount">{formatPaise(owed.principal)}</span>],
                [interest, <span key="i" className="amount">{formatPaise(owed.interest)}</span>],
                [t(lent ? 'vaddiAhead' : 'interestAhead'), owed.ahead > 0 && <span key="a" className="amount">{formatPaise(owed.ahead)}</span>],
                [t('reportTotal'), <span key="t" className="figure text-2xl">{formatPaise(total)}</span>],
              ]} />
              <p className="text-sm text-ink-soft">
                {[
                  lent ? t('statementCounted', { from: day(loan.start_date), time: timeText(words, timeBetween(loan.start_date, asOf)) }) : t('estimateNote'),
                  lent && owed.counted && t(brokenWords[owed.counted]),
                  asOf > book.today && t('statementIfNothing'),
                ].filter(Boolean).join(' ')}
              </p>
            </>
          )}
        </section>

        {lent && (
          <div className="whole grid grid-cols-2 gap-8 pt-16 text-sm leading-snug @xl:gap-20">
            <p className="min-w-0 border-t border-ink pt-2 wrap-anywhere">{t('statementSignLender')}<span className="block text-ink-soft">{owner.name}</span></p>
            <p className="min-w-0 border-t border-ink pt-2 wrap-anywhere">{t('statementSignBorrower')}<span className="block text-ink-soft">{name}</span></p>
          </div>
        )}
        <p className="text-center text-sm text-ink-soft">{t('statementMade', { date: day(book.today) })}</p>
      </article>
    </>
  )
}
