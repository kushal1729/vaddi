'use client'
import Link from 'next/link'
import { use, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { DeleteLoan, DueLine, Figure, Heading, Ledger, PaymentForm } from '@/components/parts'
import { Proofs } from '@/components/proofs'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend, linkFunding } from '@/lib/backend'
import type { LentLoan } from '@/lib/book'
import { formatPaise, parseRupees } from '@/lib/money'

/** wa.me needs the country code; a bare ten-digit number is Indian. */
const whatsappNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '')
  return digits.length === 10 ? `91${digits}` : digits
}

export default function LentLoanPage({ params }: PageProps<'/lent/[id]'>) {
  const { id } = use(params)
  const { t, day } = useI18n()
  const loan = useBook().book.lent.find((l) => l.id === id)
  if (!loan) return <p data-side="lent">{t('loanNotFound')} <Link href="/lent" className="link">{t('seeAll')}</Link></p>
  const { borrower, status, dues } = loan
  const reminder = borrower.phone && dues.overdue > 0 && t('remindText', {
    name: borrower.name, amount: formatPaise(dues.overdue), principal: formatPaise(loan.principal_paise), date: day(dues.since!),
  })
  return (
    <div data-side="lent" className="grid gap-8">
      <Heading side="lent" title={borrower.name} back>
        <p className="text-lg">{t('loanLine', { principal: formatPaise(loan.principal_paise), rate: formatPaise(loan.annual_bps / 12), date: day(loan.start_date) })}</p>
        {loan.compounding === 'yearly' && <p>{t('unpaidVaddi')}: {t('joinsYearly')}</p>}
        {loan.notes && <p className="break-words text-ink-soft">{loan.notes}</p>}
        <p className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {borrower.phone && <a className="link" href={`tel:${borrower.phone}`}>{borrower.phone}</a>}
          {reminder && <a className="link" target="_blank" rel="noreferrer" href={`https://wa.me/${whatsappNumber(borrower.phone!)}?text=${encodeURIComponent(reminder)}`}>{t('remind')}</a>}
        </p>
      </Heading>
      <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-3">
        <Figure label={t(status.interestDue < 0 ? 'vaddiAhead' : 'vaddiDue')} paise={Math.abs(status.interestDue)} />
        <Figure label={t(status.principalDue < 0 ? 'principalOver' : 'principalLeft')} paise={Math.abs(status.principalDue)} />
        <Figure label={t('vaddiReceived')} paise={status.interestCollected} />
      </dl>
      <div className="rounded-sm bg-tint p-4 text-lg"><DueLine loan={loan} /></div>
      <div className="grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
        <div className="grid gap-8">
          <PaymentForm key={`${loan.lines.length}:${dues.overdue}`} side="lent" loan={loan} />
          <Ledger side="lent" loan={loan} />
        </div>
        <div className="grid gap-8">
          <Proofs side="lent" loanId={id} documents={loan.documents} usual="promissory_note" />
          <Funding key={loan.sources.length} loan={loan} />
          <EditBorrower loan={loan} />
          <DeleteLoan side="lent" loan={loan} />
        </div>
      </div>
    </div>
  )
}

function Funding({ loan }: { loan: LentLoan }) {
  const { t } = useI18n()
  const { book, refresh } = useBook()
  const [open, setOpen] = useState(false)
  const own = Math.max(loan.stillOut - loan.sources.reduce((sum, s) => sum + s.inUse, 0), 0)
  const unlinked = loan.principal_paise - loan.sources.reduce((sum, s) => sum + s.amount_paise, 0)
  const banks = book.bank.filter((b) => b.free > 0 && !loan.sources.some((s) => s.bank_loan_id === b.id))
  const link = useSubmit(async (form) => {
    const bank = banks.find((b) => b.id === text(form, 'bank'))!
    const most = Math.min(unlinked, bank.free)
    const typed = text(form, 'amount')
    const amount = typed ? parseRupees(typed) : most
    if (!amount) throw new Say('enterAmount')
    if (amount > most) throw new Say('tooMuchFromBank', { amount: formatPaise(most) })
    await linkFunding(loan.id, bank.id, amount)
    await refresh()
  })
  const unlink = useSubmit(async (form) => {
    const { error } = await backend().from('funding_links').delete().match({ loan_id: loan.id, bank_loan_id: text(form, 'bank') })
    if (error) throw new Error(error.message)
    await refresh()
  })
  return (
    <section aria-labelledby="funding" className="sheet grid gap-3">
      <h2 id="funding" className="text-2xl font-semibold">{t('fundedBy')}</h2>
      {loan.sources.length === 0 ? <p>{t('allOwn')}</p> : (
        <>
          <ul>
            {loan.sources.map((source) => (
              <li key={source.bank_loan_id} data-side="owe" className="grid grid-cols-[1fr_auto] gap-x-4 border-b border-rule py-2">
                <Link href={`/owe/${source.bank_loan_id}`} className="link truncate text-side">{source.bank.bank_name}</Link>
                <span className="amount">{formatPaise(source.inUse)}</span>
                <span className="text-ink-soft">{t('costsYou', { amount: formatPaise(source.cost) })}</span>
                <form onSubmit={unlink.onSubmit}><input type="hidden" name="bank" value={source.bank_loan_id} /><button className="link text-ink-soft" disabled={unlink.busy}>{t('unlink')}</button></form>
              </li>
            ))}
            {own > 0 && <li className="flex justify-between gap-4 py-2"><span>{t('fromOwn')}</span><span className="amount">{formatPaise(own)}</span></li>}
          </ul>
          {unlink.error && <p role="alert" className="error">{unlink.error}</p>}
          {!loan.settled && <p className="font-semibold">{t(loan.keeps < 0 ? 'youLose' : 'youKeep', { amount: formatPaise(Math.abs(loan.keeps)) })}</p>}
        </>
      )}
      {banks.length > 0 && unlinked > 0 && !loan.settled && (open ? (
        <form onSubmit={link.onSubmit} className="grid gap-3">
          <label className="field">{t('linkBank')}
            <select name="bank">{banks.map((b) => <option key={b.id} value={b.id}>{t('bankFree', { bank: b.bank_name, amount: formatPaise(b.free) })}</option>)}</select>
          </label>
          <label className="field">{t('amountFromBank')}<input name="amount" inputMode="decimal" placeholder={formatPaise(Math.min(unlinked, banks[0]!.free)).replace('₹', '')} /></label>
          {link.error && <p role="alert" className="error">{link.error}</p>}
          <div className="flex flex-wrap items-center gap-5">
            <button className="button" disabled={link.busy}>{t('saveLink')}</button>
            <button type="button" className="link" onClick={() => setOpen(false)}>{t('cancel')}</button>
          </div>
        </form>
      ) : <button className="link justify-self-start" onClick={() => setOpen(true)}>{t('linkBank')}</button>)}
    </section>
  )
}

function EditBorrower({ loan }: { loan: LentLoan }) {
  const { t } = useI18n()
  const { refresh } = useBook()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = text(form, 'name')
    if (!name) throw new Say('enterName')
    const { error } = await backend().from('borrowers').update({ name, phone: text(form, 'phone') || null }).eq('id', loan.borrower_id)
    if (error) throw new Error(error.message)
    await refresh()
    setOpen(false)
  })
  if (!open) return <button className="link justify-self-start" onClick={() => setOpen(true)}>{t('editBorrower')}</button>
  return (
    <form onSubmit={onSubmit} className="sheet grid gap-3">
      <label className="field">{t('name')}<input name="name" required maxLength={200} defaultValue={loan.borrower.name} /></label>
      <label className="field">{t('phoneOptional')}<input name="phone" type="tel" maxLength={20} defaultValue={loan.borrower.phone ?? ''} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap items-center gap-5">
        <button className="button" disabled={busy}>{t('saveChanges')}</button>
        <button type="button" className="link" onClick={() => setOpen(false)}>{t('cancel')}</button>
      </div>
    </form>
  )
}
