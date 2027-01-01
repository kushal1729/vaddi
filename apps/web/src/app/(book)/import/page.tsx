'use client'
import { Download, FileUp } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState, type ChangeEvent } from 'react'
import { useBook } from '@/components/book-provider'
import { Choices, Heading } from '@/components/parts'
import { useSubmit } from '@/components/use-submit'
import { languages, Say, useI18n, type Key, type Lang } from '@/i18n'
import { translate } from '@/i18n/all'
import { toCsv } from '@/lib/csv'
import { backupToChanges, fields, linesToChanges, readBackup, readCells, readLine, type Field, type Line, type Problem } from '@/lib/import'
import { formatPaise } from '@/lib/money'
import { showName } from '@/lib/names'
import { saveFile } from '@/lib/save-file'

const titles = { name: 'name', phone: 'bringPhone', amount: 'bringAmount', vaddi: 'bringVaddi', given: 'bringGiven', paidUpTo: 'bringUpTo', note: 'note' } satisfies Record<Field, Key>
const hints: Record<Field, RegExp> = { name: /name|borrower/i, phone: /phone|mobile/i, amount: /amount|principal/i, vaddi: /vaddi|rate|interest/i, given: /given|start|date/i, paidUpTo: /paid|up ?to/i, note: /note|remark/i }
const MOST = 500

/** Which column holds what: by its title in any language, otherwise in the order of our own sheet. */
function guess(head: string[]): (Field | '')[] {
  const taken = new Set<Field>()
  const take = (field?: Field) => (field && !taken.has(field) ? (taken.add(field), field) : '')
  const exact = head.map((cell) => take(fields.find((field) => (Object.keys(languages) as Lang[]).some((lang) => translate(lang, titles[field]).toLowerCase() === cell.toLowerCase()))))
  const close = exact.map((field, i) => field || take([...fields].reverse().find((f) => hints[f].test(head[i]!))))
  return close.some(Boolean) ? close : head.map((_, i) => fields[i] ?? '')
}

export default function Import() {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const book = useMemo(() => readBackup(text), [text])
  const rows = useMemo(() => (book ? [] : readCells(text)), [book, text])

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const read = file.size < 30_000_000 ? await file.text() : ''
    const unreadable = !read || read.includes('\0') || read.startsWith('PK') // an Excel workbook is a zip file
    setFailed(unreadable)
    setText(unreadable ? '' : read)
  }
  const template = () => saveFile(new Blob([toCsv([fields.map((field) => t(titles[field]))])], { type: 'text/csv' }), 'vaddi-loans.csv')
  return (
    <>
      <Heading title={t('bringIn')} detail={t('bringText')} />
      <section className="panel grid gap-6">
        <div className="flex flex-wrap gap-3">
          <label className="button quiet cursor-pointer focus-within:outline-2 focus-within:outline-offset-2"><FileUp aria-hidden size={18} />{t('bringFile')}<input type="file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" className="sr-only" onChange={choose} /></label>
          <button type="button" className="button quiet" onClick={template}><Download aria-hidden size={18} />{t('bringTemplate')}</button>
        </div>
        <p className="hint">{t('bringFileHint')}</p>
        {failed && <p role="alert" className="error">{t('bringBadFile')}</p>}
        <label className="field">{t('bringPaste')}
          <textarea rows={6} value={book ? '' : text} onChange={(e) => { setFailed(false); setText(e.target.value) }} spellCheck={false} className="font-mono text-sm" />
        </label>
      </section>
      {book && <WholeBook book={book} />}
      {rows.length > 0 && <Loans key={rows[0]!.join()} rows={rows} />}
    </>
  )
}

function Loans({ rows }: { rows: string[][] }) {
  const { t, day } = useI18n()
  const router = useRouter()
  const { book, record } = useBook()
  const [columns, setColumns] = useState(() => guess(rows[0]!))
  const [order, setOrder] = useState<'day' | 'month'>(book.lender?.country === 'US' ? 'month' : 'day')
  const width = Math.max(...rows.map((row) => row.length))
  const read = rows.map((cells, i) => ({ row: i + 1, line: readLine(cells, columns, book.today, order === 'month') }))
  const [first, ...rest] = read
  const body = typeof first!.line === 'string' && first!.line !== 'bringNoName' ? rest : read // the titles
  const good = body.flatMap(({ line }) => (typeof line === 'string' ? [] : [line]))
  const bad = body.filter((item): item is { row: number; line: Problem } => typeof item.line === 'string')
  const save = useSubmit(async () => {
    if (rows.length > MOST + 1) throw new Say('bringTooMany')
    await record(t('bringDone', { count: good.length }), ...linesToChanges(good, book.people))
    router.push('/lent')
  })
  return (
    <form onSubmit={save.onSubmit} className="panel grid min-w-0 gap-6">
      <div className="grid min-w-0 gap-3">
        <h2 className="panel-title">{t('bringColumns')}</h2>
        <div className="relative -mx-5 overflow-x-auto px-5 pb-2 sm:-mx-6 sm:px-6">
          <table className="text-sm">
            <thead><tr>{Array.from({ length: width }, (_, i) => (
              <th key={i} className="p-1 text-left align-bottom">
                <label className="field"><span className="sr-only">{`${t('bringColumns')} ${i + 1}`}</span>
                  <select className="w-44" value={columns[i] ?? ''} onChange={(e) => setColumns(Array.from({ length: width }, (_, n) => (n === i ? (e.target.value as Field | '') : columns[n] === e.target.value ? '' : columns[n] ?? '')))}>
                    <option value="">{t('bringSkip')}</option>
                    {fields.map((field) => <option key={field} value={field}>{t(titles[field])}</option>)}
                  </select>
                </label>
              </th>
            ))}</tr></thead>
            <tbody className="divide-y divide-line">{rows.slice(0, 3).map((cells, i) => <tr key={i}>{Array.from({ length: width }, (_, n) => <td key={n} className="max-w-44 truncate px-3 py-2 text-ink-soft">{cells[n]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </div>
      <Choices name="order" legend="bringOrder" options={['day', 'month']} value={order} onChange={setOrder} show={(option) => t(option === 'day' ? 'bringDayFirst' : 'bringMonthFirst')} />
      {good.length > 0 && (
        <div className="grid gap-1">
          <h2 className="panel-title">{t('bringFound')}</h2>
          <ul className="divide-y divide-line">{good.slice(0, 4).map((line, i) => <Found key={i} line={line} day={day} />)}</ul>
          <p className="hint mt-2">{t('bringSame')}</p>
        </div>
      )}
      {bad.length > 0 && (
        <details className="rounded-control bg-late-tint p-4 text-late" open={good.length === 0}>
          <summary className="cursor-pointer font-medium">{t('bringProblems', { count: bad.length })}</summary>
          <ul className="mt-2 grid gap-1 text-sm">{bad.slice(0, 50).map(({ row, line }) => <li key={row}>{t('bringProblem', { row, problem: t(line) })}</li>)}</ul>
        </details>
      )}
      {save.error && <p role="alert" className="error">{save.error}</p>}
      <button className="button large" disabled={save.busy || good.length === 0}>{t('bringAdd', { count: good.length })}</button>
    </form>
  )
}

function Found({ line, day }: { line: Line; day: (date: string) => string }) {
  const { t } = useI18n()
  return (
    <li className="flex items-baseline justify-between gap-4 py-3">
      <span className="min-w-0"><span className="block truncate font-semibold">{showName(line.name)}</span><span className="block text-sm text-ink-soft">{[line.phone, day(line.start), line.paidOn && t('bringUpToDate', { date: day(line.paidOn) })].filter(Boolean).join(', ')}</span></span>
      <span className="shrink-0 text-right"><span className="amount block">{formatPaise(line.principal)}</span><span className="block text-sm text-ink-soft">{t('vaddiEach', { rate: formatPaise(line.bps / 12) })}</span></span>
    </li>
  )
}

function WholeBook({ book: file }: { book: NonNullable<ReturnType<typeof readBackup>> }) {
  const { t } = useI18n()
  const router = useRouter()
  const { book, record } = useBook()
  const empty = book.lent.length + book.bank.length === 0
  const save = useSubmit(async () => {
    await record(t('bringBookDone'), ...backupToChanges(file))
    router.push('/')
  })
  return (
    <form onSubmit={save.onSubmit} className="panel grid gap-5">
      <p className="font-medium">{t('bringBook', { loans: file.loans.length, people: file.borrowers.length, banks: file.bankLoans.length, entries: file.entries.length })}</p>
      {!empty && <p role="alert" className="error">{t('bringNotEmpty')}</p>}
      {save.error && <p role="alert" className="error">{save.error}</p>}
      <button className="button large" disabled={!empty || save.busy}>{t('bringBookAdd')}</button>
    </form>
  )
}
