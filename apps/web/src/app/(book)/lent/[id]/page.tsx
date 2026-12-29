'use client'
import { MessageCircle } from 'lucide-react'
import Link from 'next/link'
import { use, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Bar, DeleteLoan, Heading, Passbook, Portrait, Stat, StatusChip, useLoanLine } from '@/components/parts'
import { RecordButton } from '@/components/payment'
import { Proofs } from '@/components/proofs'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend, linkFunding } from '@/lib/backend'
import type { LentLoan } from '@/lib/book'
import { formatPaise, parseRupees, plainAmount } from '@/lib/money'

/** wa.me needs the country code; a bare ten-digit number is Indian. */
const whatsappNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '')
  return digits.length === 10 ? `91${digits}` : digits
}

export default function LentLoanPage({ params }: PageProps<'/lent/[id]'>) {
  const { id } = use(params)
  const { t, day } = useI18n()
  const { lentLine } = useLoanLine()
  const loan = useBook().book.lent.find((l) => l.id === id)
  if (!loan) return <p data-side="lent">{t('loanNotFound')} <Link href="/lent" className="link">{t('seeAll')}</Link></p>
  const { borrower, status, dues } = loan
  const reminder = borrower.phone && dues.overdue > 0 && t('remindText', {
    name: borrower.name, amount: formatPaise(dues.overdue), principal: formatPaise(loan.principal_paise), date: day(dues.since!),
  })
  const repaid = loan.principal_paise - loan.stillOut
  return (
    <div data-side="lent" className="grid gap-8">
      <Heading
        back={{ href: '/lent', label: t('lent') }}
        portrait={<Portrait side="lent" name={borrower.name} large />}
        title={borrower.name}
        detail={(
          <>
            <p>{lentLine(loan)}</p>
            {borrower.phone && <a className="link" href={`tel:${borrower.phone}`}>{borrower.phone}</a>}
          </>
        )}
      >
        {reminder && <a className="button quiet" target="_blank" rel="noreferrer" href={`https://wa.me/${whatsappNumber(borrower.phone!)}?text=${encodeURIComponent(reminder)}`}><MessageCircle aria-hidden size={18} />{t('remind')}</a>}
        {!loan.settled && <RecordButton main side="lent" loan={loan} name={borrower.name} />}
      </Heading>
      <dl className="panel grid gap-x-4 gap-y-6 @xs:grid-cols-2 @max-[44rem]:*:first:col-span-full @max-[44rem]:*:nth-2:col-span-full @3xl:grid-cols-[1.4fr_1fr_1fr_1fr] @3xl:gap-x-6">
        <Stat label={t(status.principalDue < 0 ? 'principalOver' : 'principalLeft')} value={formatPaise(Math.abs(status.principalDue))}>
          <Bar done={repaid} total={loan.principal_paise} />
          <span className="mt-2 block">{t('repaidLine', { done: formatPaise(repaid), total: formatPaise(loan.principal_paise) })}</span>
        </Stat>
        <Stat label={t(status.interestDue < 0 ? 'vaddiAhead' : 'vaddiDue')} value={formatPaise(Math.abs(status.interestDue))}><StatusChip loan={loan} /></Stat>
        <Stat label={t('vaddiEachMonth')} value={formatPaise(loan.monthly)} />
        <Stat label={t('vaddiReceived')} value={formatPaise(status.interestCollected)} />
      </dl>
      <div className="grid items-start gap-6 @4xl:grid-cols-[1.6fr_1fr]">
        <Passbook side="lent" loan={loan} />
        <div className="grid gap-6">
          <Proofs side="lent" loanId={id} documents={loan.documents} usual="promissory_note" />
          <Funding key={loan.sources.length} loan={loan} />
          {(loan.notes || loan.compounding === 'yearly') && (
            <div className="grid gap-1 px-1 text-ink-soft">
              {loan.compounding === 'yearly' && <p>{t('joinsYearlyLine')}</p>}
              {loan.notes && <p className="break-words">{loan.notes}</p>}
            </div>
          )}
          <div className="grid justify-items-start gap-3 px-1">
            <EditBorrower loan={loan} />
            <DeleteLoan side="lent" loan={loan} />
          </div>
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
    <section aria-labelledby="funding" className="panel grid gap-4">
      <h2 id="funding" className="panel-title">{t('fundedBy')}</h2>
      {loan.sources.length === 0 ? <p className="text-ink-soft">{t('allOwn')}</p> : (
        <>
          <ul className="divide-y divide-line">
            {loan.sources.map((source) => (
              <li key={source.bank_loan_id} className="grid grid-cols-[1fr_auto] gap-x-4 py-3 first:pt-0">
                <Link href={`/owe/${source.bank_loan_id}`} className="link truncate font-semibold">{source.bank.bank_name}</Link>
                <span className="amount">{formatPaise(source.inUse)}</span>
                <span className="text-sm text-ink-soft">{t('costsYou', { amount: formatPaise(source.cost) })}</span>
                <form onSubmit={unlink.onSubmit} className="text-right"><input type="hidden" name="bank" value={source.bank_loan_id} /><button className="link text-sm text-ink-soft" disabled={unlink.busy}>{t('unlink')}</button></form>
              </li>
            ))}
            {own > 0 && <li className="flex justify-between gap-4 py-3"><span>{t('fromOwn')}</span><span className="amount">{formatPaise(own)}</span></li>}
          </ul>
          {unlink.error && <p role="alert" className="error">{unlink.error}</p>}
          {!loan.settled && <p data-side={loan.keeps < 0 ? 'owe' : 'lent'} className="rounded-control bg-tint px-4 py-3 font-medium text-side">{t(loan.keeps < 0 ? 'youLose' : 'youKeep', { amount: formatPaise(Math.abs(loan.keeps)) })}</p>}
        </>
      )}
      {banks.length > 0 && unlinked > 0 && !loan.settled && <button className="button quiet" onClick={() => setOpen(true)}>{t('linkBank')}</button>}
      {open && (
        <Sheet title={t('linkBank')} detail={loan.borrower.name} onClose={() => setOpen(false)}>
          <form onSubmit={link.onSubmit} className="grid gap-5">
            <label className="field">{t('moneyFrom')}
              <select name="bank">{banks.map((b) => <option key={b.id} value={b.id}>{t('bankFree', { bank: b.bank_name, amount: formatPaise(b.free) })}</option>)}</select>
            </label>
            <label className="field money">{t('amountFromBank')}<input name="amount" inputMode="decimal" autoComplete="off" placeholder={plainAmount(Math.min(unlinked, banks[0]?.free ?? 0))} /></label>
            {link.error && <p role="alert" className="error">{link.error}</p>}
            <button className="button large" disabled={link.busy}>{t('saveLink')}</button>
          </form>
        </Sheet>
      )}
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
  return (
    <>
      <button className="link min-h-8 text-sm text-ink-soft" onClick={() => setOpen(true)}>{t('editBorrower')}</button>
      {open && (
        <Sheet title={t('editBorrower')} detail={loan.borrower.name} onClose={() => setOpen(false)}>
          <form onSubmit={onSubmit} className="grid gap-5">
            <label className="field">{t('name')}<input name="name" required maxLength={200} autoComplete="off" defaultValue={loan.borrower.name} /></label>
            <label className="field">{t('phoneOptional')}<input name="phone" type="tel" maxLength={20} autoComplete="off" defaultValue={loan.borrower.phone ?? ''} /></label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button large" disabled={busy}>{t('saveChanges')}</button>
          </form>
        </Sheet>
      )}
    </>
  )
}
