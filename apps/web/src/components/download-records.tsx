'use client'
import { Download } from 'lucide-react'
import { useI18n } from '@/i18n'
import type { HistoryItem } from '@/lib/book'
import { toCsv } from '@/lib/csv'
import { formatPaise } from '@/lib/money'
import { useBook } from './book-provider'
import { useEntryName, useLoanLine } from './parts'

/** Saves these entries as a statement for Excel. Reversed ones stay listed but out of the money columns, so totals add up. */
export function DownloadRecords({ items }: { items: HistoryItem[] }) {
  const { t } = useI18n()
  const { book } = useBook()
  const nameOf = useEntryName()
  const { lentLine, bankLine } = useLoanLine()
  if (items.length === 0) return null
  function save() {
    const loanLines = new Map([...book.lent.map((l) => [l.id, lentLine(l)] as const), ...book.bank.map((b) => [b.id, bankLine(b)] as const)])
    const rows = items.map((item) => {
      const gone = item.reversed !== undefined
      const rupees = (item.amount / 100).toFixed(2)
      const notes = [item.what === 'loan' && loanLines.get(item.loanId), item.note, gone && t('reversed', { reason: item.reversed! }), gone && formatPaise(item.amount)]
      return [item.date, item.name, t(item.side), nameOf(item.side, item.what), !gone && item.cashIn ? rupees : '', !gone && !item.cashIn ? rupees : '', notes.filter(Boolean).join(', ')]
    })
    const url = URL.createObjectURL(new Blob([toCsv([[t('date'), t('name'), t('sideColumn'), t('details'), t('inColumn'), t('outColumn'), t('note')], ...rows])], { type: 'text/csv' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `vaddi-${book.today}.csv` })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000) // some browsers read the file only after the click returns
  }
  return <button type="button" className="button quiet" onClick={save}><Download aria-hidden size={18} />{t('downloadRecords')}</button>
}
