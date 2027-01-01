'use client'
import { Download } from 'lucide-react'
import { useI18n } from '@/i18n'
import type { HistoryItem } from '@/lib/book'
import { toCsv } from '@/lib/csv'
import { formatPaise } from '@/lib/money'
import { saveFile } from '@/lib/save-file'
import { useBook } from './book-provider'
import { useEntryName, useLoanLine } from './parts'

/** Rows saved as a file for Excel. They are put together only when asked for. */
export function ExcelButton({ label, name, rows }: { label: string; name: string; rows: () => string[][] }) {
  return <button type="button" className="button quiet" onClick={() => saveFile(new Blob([toCsv(rows())], { type: 'text/csv' }), `${name}.csv`)}><Download aria-hidden size={18} />{label}</button>
}

/** Saves these entries as a statement for Excel. Reversed ones, and money let go, stay listed but out of the money columns, so totals add up. */
export function DownloadRecords({ items }: { items: HistoryItem[] }) {
  const { t } = useI18n()
  const { book } = useBook()
  const nameOf = useEntryName()
  const { lentLine, bankLine } = useLoanLine()
  if (items.length === 0) return null
  function rows() {
    const loanLines = new Map([...book.lent.map((l) => [l.id, lentLine(l)] as const), ...book.bank.map((b) => [b.id, bankLine(b)] as const)])
    return [[t('date'), t('name'), t('sideColumn'), t('details'), t('inColumn'), t('outColumn'), t('note')], ...items.map((item) => {
      const gone = item.reversed !== undefined
      const cashIn = gone ? null : item.cashIn
      const rupees = (item.amount / 100).toFixed(2)
      const notes = [item.what === 'loan' && loanLines.get(item.loanId), item.note, gone && t('reversed', { reason: item.reversed! }), cashIn === null && item.amount > 0 && formatPaise(item.amount)]
      return [item.date, item.name, t(item.side), nameOf(item.side, item.what), cashIn === true ? rupees : '', cashIn === false ? rupees : '', notes.filter(Boolean).join(', ')]
    })]
  }
  return <ExcelButton label={t('downloadRecords')} name={`vaddi-${book.today}`} rows={rows} />
}
