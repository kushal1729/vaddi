'use client'
import { ArrowUpRight, ChevronRight, Landmark, Plus, ReceiptIndianRupee, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { useI18n } from '@/i18n'
import type { BankLoan, LentLoan } from '@/lib/book'
import { useBookState } from './book-provider'
import { Portrait, StatusChip, useLoanLine, type Side } from './parts'
import { PaymentSheet } from './payment'
import { Sheet } from './sheet'

const row = 'flex w-full cursor-pointer items-center gap-4 rounded-panel p-4 text-left ring-1 ring-line transition-shadow hover:ring-edge'

function Choice({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-control bg-tint text-side"><Icon aria-hidden /></span>
      <span className="min-w-0 grow"><strong className="block font-semibold">{title}</strong><span className="block leading-snug text-ink-soft">{hint}</span></span>
      <ChevronRight aria-hidden size={20} className="shrink-0 text-ink-soft" />
    </>
  )
}

/** The one button that starts any entry, from any page. */
export function NewEntry({ label }: { label?: boolean }) {
  const { t } = useI18n()
  const { book } = useBookState()
  const { lentLine, bankLine } = useLoanLine()
  const [step, setStep] = useState<'menu' | 'pick' | { side: Side; loan: LentLoan | BankLoan }>()
  const close = () => setStep(undefined)
  const pick = (side: Side, title: string, loans: { loan: LentLoan | BankLoan; name: string; photo?: string }[]): ReactNode => loans.length > 0 && (
    <section data-side={side} className="grid gap-2">
      <h3 className="font-semibold text-side">{title}</h3>
      {loans.map(({ loan, name, photo }) => (
        <button key={loan.id} className={row} onClick={() => setStep({ side, loan })}>
          <Portrait side={side} name={name} photo={photo} />
          <span className="min-w-0 grow"><span className="block truncate font-semibold">{name}</span><span className="block truncate text-sm text-ink-soft">{'number' in loan ? lentLine(loan) : bankLine(loan)}</span></span>
          <StatusChip loan={loan} />
        </button>
      ))}
    </section>
  )
  const lent = book?.lent.filter((l) => !l.settled).map((loan) => ({ loan, name: loan.borrower.name, photo: loan.borrower.photo })) ?? []
  const bank = book?.bank.filter((b) => !b.settled).map((loan) => ({ loan, name: loan.bank_name })) ?? []
  return (
    <>
      {label
        ? <button className="button w-full" onClick={() => setStep('menu')}><Plus aria-hidden size={20} />{t('newEntry')}</button>
        : <button className="button mx-auto mt-2 size-12 rounded-full p-0" aria-label={t('newEntry')} onClick={() => setStep('menu')}><Plus aria-hidden className="mt-0!" /></button>}
      {step === 'menu' && (
        <Sheet title={t('newTitle')} onClose={close}>
          <div className="grid gap-3">
            <button className={row} onClick={() => setStep('pick')}><Choice icon={ReceiptIndianRupee} title={t('recordPayment')} hint={t('newPaymentHint')} /></button>
            <Link data-side="lent" href="/lent?add" className={row} onClick={close}><Choice icon={ArrowUpRight} title={t('addLent')} hint={t('newLentHint')} /></Link>
            <Link data-side="owe" href="/owe?add" className={row} onClick={close}><Choice icon={Landmark} title={t('addOwed')} hint={t('newOwedHint')} /></Link>
          </div>
        </Sheet>
      )}
      {step === 'pick' && (
        <Sheet title={t('choosePayment')} onClose={close}>
          <div className="grid gap-6">
            {lent.length + bank.length === 0 && <p>{t('noLoansYet')}</p>}
            {pick('lent', t('collectNow'), lent)}
            {pick('owe', t('payNow'), bank)}
          </div>
        </Sheet>
      )}
      {typeof step === 'object' && <PaymentSheet {...step} onClose={close} />}
    </>
  )
}
