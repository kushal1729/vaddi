'use client'
import { addMonths, emi, monthlyInterest } from '@vaddi/engine'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Heading, LoanList, loanHref, Stat, useLoanLine } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n, type Key } from '@/i18n'
import { formatPaise, parsePercent, parseRupees, plainAmount, today } from '@/lib/money'
import { BankLoanPage } from './loan'

const kinds: Record<string, Key> = { gold: 'gold', home: 'homeLoan', personal: 'personal', other: 'otherLoan' }

export default function Owe() {
  const id = useSearchParams().get('id')
  return id ? <BankLoanPage key={id} id={id} /> : <BankLoans />
}

function BankLoans() {
  const { t } = useI18n()
  const { bankLine } = useLoanLine()
  const { bank, totals } = useBook().book
  const adding = useSearchParams().has('add')
  return (
    <>
      <Heading title={t('owe')} detail={bank.length > 0 ? t('runningCount', { count: bank.filter((loan) => !loan.settled).length }) : t('noneOwed')}>
        <Link href="/owe?add" scroll={false} className="button">{t('addOwed')}</Link>
      </Heading>
      {bank.length > 0 && (
        <dl className="panel grid gap-x-4 gap-y-5 @xs:grid-cols-2 @max-[38rem]:*:first:col-span-full @2xl:grid-cols-3">
          <Stat label={t('principalLeft')} value={formatPaise(totals.owedPrincipal)} />
          <Stat label={t('interestDue')} value={formatPaise(totals.owedInterest)} />
          <Stat label={t('interestEachMonth')} value={formatPaise(totals.charged)} />
        </dl>
      )}
      <LoanList side="owe" loans={bank} row={(loan) => ({
        name: loan.bank_name,
        line: t('kindLine', {
          kind: t(kinds[loan.kind]!),
          line: bankLine(loan),
        }),
      })} />
      {adding && <AddBankLoan />}
    </>
  )
}

function AddBankLoan() {
  const { t, day } = useI18n()
  const router = useRouter()
  const { record } = useBook()
  const id = useRef(crypto.randomUUID())
  const [repayment, setRepayment] = useState('emi')
  const [start, setStart] = useState(today())
  const [suggested, setSuggested] = useState<number>()

  const read = (form: FormData) => ({
    principal: parseRupees(text(form, 'principal')),
    rate: parsePercent(text(form, 'rate')),
    months: /^\d{1,3}$/.test(text(form, 'months')) ? Number(text(form, 'months')) : null,
  })
  const suggest = (form: FormData) => {
    const { principal, rate, months } = read(form)
    setSuggested(principal && rate !== null && rate <= 100000 && months ? emi(principal, rate, months) : undefined)
  }
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const { principal, rate, months } = read(form)
    if (!principal) throw new Say('enterAmount')
    if (rate === null || rate > 100000) throw new Say('enterRate')
    const first = repayment === 'bullet' ? null : text(form, 'first')
    const ends = repayment === 'emi' ? null : text(form, 'ends') || null
    for (const date of [first, ends]) if (date && date <= start) throw new Say('dateAfter', { date: day(start) })
    let emiPaise: number | null = null
    if (repayment === 'emi') {
      if (!months || months > 600) throw new Say('enterMonths')
      const typed = text(form, 'emi')
      emiPaise = typed ? parseRupees(typed) : emi(principal, rate, months)
      if (!emiPaise) throw new Say('enterAmount')
      if (emiPaise <= monthlyInterest(principal, rate)) throw new Say('emiTooSmall')
    }
    await record(t('saved'), { table: 'bank_loans', rows: [{
      id: id.current, bank_name: text(form, 'bank'), kind: text(form, 'kind'), repayment, principal_paise: principal, annual_bps: rate,
      start_date: start, first_due_on: first, ends_on: ends, emi_months: repayment === 'emi' ? months : null, emi_paise: emiPaise, notes: text(form, 'notes') || null,
    }] })
    router.replace(loanHref('owe', id.current))
  })
  return (
    <Sheet title={t('addOwed')} onClose={() => router.replace('/owe', { scroll: false })}>
      <form onSubmit={onSubmit} onChange={(e) => suggest(new FormData(e.currentTarget))} className="form-grid">
        <label className="field">{t('kind')}
          <select name="kind">{Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{t(label)}</option>)}</select>
        </label>
        <label className="field">{t('bankName')}<input name="bank" required pattern=".*\S.*" maxLength={200} /></label>
        <label className="field money wide">{t('amountOwed')}<input name="principal" inputMode="decimal" required placeholder={plainAmount(1_00_000_00)} aria-describedby="owed-hint" /><span id="owed-hint" className="hint">{t('amountOwedHint')}</span></label>
        <label className="field">{t('asOn')}<input name="start" type="date" required value={start} max={today()} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="field">{t('yearlyRate')}<input name="rate" inputMode="decimal" required placeholder="10.5" /></label>
        <label className="field">{t('howRepaid')}
          <select value={repayment} onChange={(e) => setRepayment(e.target.value)}>
            <option value="emi">{t('byEmi')}</option><option value="interest">{t('byInterest')}</option><option value="bullet">{t('byBullet')}</option>
          </select>
        </label>
        {repayment !== 'bullet' && start && (
          <label className="field">{t(repayment === 'emi' ? 'firstEmiOn' : 'firstInterestOn')}
            <input key={start} name="first" type="date" required defaultValue={addMonths(start, 1)} min={start} />
          </label>
        )}
        {repayment === 'emi' ? (
          <>
            <label className="field">{t('emisLeft')}<input name="months" inputMode="numeric" required placeholder="24" /></label>
            <label className="field">{t('emiAmount')}
              <input name="emi" inputMode="decimal" required={!suggested} />
              {suggested && <span className="hint">{t('emiHint', { amount: formatPaise(suggested) })}</span>}
            </label>
          </>
        ) : <label className="field">{t(repayment === 'bullet' ? 'endsOn' : 'endsOnOptional')}<input name="ends" type="date" required={repayment === 'bullet'} min={start} /></label>}
        <label className="field wide">{t('bankNotes')}<input name="notes" maxLength={500} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('saveLoan')}</button>
      </form>
    </Sheet>
  )
}
