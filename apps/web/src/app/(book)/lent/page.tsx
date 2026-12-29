'use client'
import { vaddiToAnnualBps } from '@vaddi/engine'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Heading, LoanList } from '@/components/parts'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { insertOnce, linkFunding } from '@/lib/backend'
import { formatPaise, parseRupees, today } from '@/lib/money'

export default function Lent() {
  const { t, day } = useI18n()
  const { lent, totals } = useBook().book
  const adding = useSearchParams().has('add')
  return (
    <div data-side="lent" className="grid gap-6">
      <Heading side="lent" title={t('lentOut')}>
        {lent.length > 0 && <p className="text-lg">{t('principalPlusVaddi', { principal: formatPaise(totals.lentPrincipal), interest: formatPaise(totals.lentInterest) })}</p>}
      </Heading>
      {adding ? <AddLent /> : <p><Link href="/lent?add" className="button">{t('addLent')}</Link></p>}
      {lent.length === 0 && !adding && <p className="text-lg">{t('noneLent')}</p>}
      <LoanList side="lent" loans={lent} row={(loan) => ({
        name: loan.borrower.name,
        line: t('loanLine', { principal: formatPaise(loan.principal_paise), rate: formatPaise(loan.annual_bps / 12), date: day(loan.start_date) }),
      })} />
    </div>
  )
}

function AddLent() {
  const { t } = useI18n()
  const router = useRouter()
  const { book, refresh } = useBook()
  const ids = useRef({ borrower: crypto.randomUUID(), loan: crypto.randomUUID() })
  const [borrower, setBorrower] = useState('')
  const [bankId, setBankId] = useState('')
  const banks = book.bank.filter((b) => b.free > 0 && !b.settled)
  const bank = banks.find((b) => b.id === bankId)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const principal = parseRupees(text(form, 'principal'))
    const vaddi = parseRupees(text(form, 'vaddi'))
    if (!principal) throw new Say('enterAmount')
    if (vaddi === null || vaddi > 8333) throw new Say('enterVaddi')
    // Everything is checked before the first save, so a mistake cannot leave half a loan behind.
    const typed = text(form, 'fromBank')
    const fromBank = bank ? (typed ? parseRupees(typed) : Math.min(principal, bank.free)) : 0
    if (bank && !fromBank) throw new Say('enterAmount')
    if (bank && fromBank! > Math.min(principal, bank.free)) throw new Say('tooMuchFromBank', { amount: formatPaise(Math.min(principal, bank.free)) })
    const name = text(form, 'name')
    if (!borrower && !name) throw new Say('enterName')

    if (!borrower) await insertOnce('borrowers', { id: ids.current.borrower, name, phone: text(form, 'phone') || null })
    await insertOnce('loans', {
      id: ids.current.loan, borrower_id: borrower || ids.current.borrower, principal_paise: principal,
      annual_bps: vaddiToAnnualBps(vaddi), start_date: text(form, 'start'), compounding: text(form, 'compounding'), notes: text(form, 'notes') || null,
    })
    if (bank) await linkFunding(ids.current.loan, bank.id, fromBank!)
    await refresh()
    router.replace(`/lent/${ids.current.loan}`)
  })
  return (
    <form onSubmit={onSubmit} className="sheet form-grid">
      <h2 className="text-2xl font-semibold">{t('addLent')}</h2>
      {book.borrowers.length > 0 && (
        <label className="field wide">{t('borrower')}
          <select value={borrower} onChange={(e) => setBorrower(e.target.value)}>
            <option value="">{t('someoneNew')}</option>
            {book.borrowers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      )}
      {!borrower && (
        <>
          <label className="field">{t('name')}<input name="name" required maxLength={200} /></label>
          <label className="field">{t('phoneOptional')}<input name="phone" type="tel" maxLength={20} /></label>
        </>
      )}
      <label className="field">{t('amountLent')}<input name="principal" inputMode="decimal" required placeholder="1,00,000" /></label>
      <label className="field">{t('vaddiRate')}<input name="vaddi" inputMode="decimal" required placeholder="2" /></label>
      <label className="field">{t('dateGiven')}<input name="start" type="date" required defaultValue={today()} max={today()} /></label>
      <label className="field">{t('unpaidVaddi')}
        <select name="compounding"><option value="none">{t('staysSimple')}</option><option value="yearly">{t('joinsYearly')}</option></select>
      </label>
      {banks.length > 0 && (
        <label className="field">{t('moneyFrom')}
          <select value={bankId} onChange={(e) => setBankId(e.target.value)}>
            <option value="">{t('ownMoney')}</option>
            {banks.map((b) => <option key={b.id} value={b.id}>{t('bankFree', { bank: b.bank_name, amount: formatPaise(b.free) })}</option>)}
          </select>
        </label>
      )}
      {bank && <label className="field">{t('amountFromBank')}<input name="fromBank" inputMode="decimal" placeholder={formatPaise(bank.free).replace('₹', '')} /></label>}
      <label className="field wide">{t('notesOptional')}<input name="notes" maxLength={500} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="wide flex flex-wrap items-center gap-5">
        <button className="button" disabled={busy}>{t('saveLoan')}</button>
        <Link href="/lent" className="link">{t('cancel')}</Link>
      </div>
    </form>
  )
}
