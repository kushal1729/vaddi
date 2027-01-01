'use client'
import { CircleAlert, MessageCircle, Phone } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { ConfirmDelete, Facts, Heading, LoanList, useLoanLine } from '@/components/parts'
import { PhotoButton } from '@/components/photo-button'
import { ScoreCard } from '@/components/score'
import { Sheet } from '@/components/sheet'
import { useSubmit } from '@/components/use-submit'
import { languages, useI18n, type Key, type Lang } from '@/i18n'
import { backend } from '@/lib/backend'
import type { Person } from '@/lib/book'
import { sure } from '@/lib/changes'
import { formatPaise } from '@/lib/money'
import { forgetPhoto } from '@/lib/photo-file'
import { fullPhone } from '@/lib/place'
import { EditPerson } from './form'

export function PersonPage({ id }: { id: string }) {
  const { t } = useI18n()
  const { lentNumber, lentTerms } = useLoanLine()
  const { book, refresh, notify } = useBook()
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const person = book.people.find((p) => p.id === id)
  if (!person) return <Heading title={t('personMissing')} back={{ href: '/people', label: t('people') }} />
  const loans = book.lent.filter((loan) => loan.borrower_id === id)
  const phone = person.phone && fullPhone(person.phone)
  const money = (amount: number) => amount > 0 && <span className="amount">{formatPaise(amount)}</span>
  return (
    <div data-side="lent" className="grid gap-8">
      <Heading
        back={{ href: '/people', label: t('people') }}
        portrait={<PhotoButton personId={id} name={person.name} photo={person.photo} />}
        title={person.name}
        detail={[person.phone, person.place].filter(Boolean).join(', ')}
      >
        {phone && (
          <>
            <a className="button quiet" href={`tel:+${phone}`}><Phone aria-hidden size={18} />{t('callShort')}</a>
            <a className="button quiet" target="_blank" rel="noreferrer" href={`https://wa.me/${phone}`}><MessageCircle aria-hidden size={18} />{t('byWhatsapp')}</a>
          </>
        )}
        <Link className="button" href={`/lent?add&to=${id}`}>{t(loans.length ? 'personLendAgain' : 'addLent')}</Link>
      </Heading>
      <div className="grid items-start gap-6 @4xl:grid-cols-[1.6fr_1fr]">
        <div className="grid gap-6">
          <section aria-labelledby="loans" className="grid gap-4">
            <div>
              <h2 id="loans" className="text-xl font-semibold">{t('personLoans')}</h2>
              <p className="hint">{t(loans.length ? 'personLoansHint' : 'personNoLoans')}</p>
            </div>
            <LoanList side="lent" loans={loans} row={(loan) => ({
              name: lentNumber(loan),
              mark: loan.number ? String(loan.number) : undefined,
              line: lentTerms(loan),
            })} />
          </section>
          {loans.length > 0 && <ScoreCard person={person} loans={loans} />}
        </div>
        <div className="grid gap-6">
          <section aria-labelledby="about" className="panel grid gap-4">
            <div className="flex items-center justify-between gap-4">
              <h2 id="about" className="panel-title">{t('details')}</h2>
              <button className="link min-h-8 text-sm" onClick={() => setEditing(true)}>{t('editDetails')}</button>
            </div>
            <Facts rows={[
              [t('personPhoneShort'), person.phone ?? t('notSaid')],
              [t('personPlaceShort'), person.place ?? t('notSaid')],
              [t('personLanguage'), person.language ? languages[person.language as Lang] : t('personLanguageSame')],
            ]} />
            {person.notes && <p className="leading-relaxed break-words whitespace-pre-line text-ink-soft">{person.notes}</p>}
          </section>
          {loans.length > 0 && (
            <section aria-labelledby="together" className="panel grid gap-4">
              <h2 id="together" className="panel-title">{t('personTogether')}</h2>
              <Facts rows={[
                [t('personLentSoFar'), money(person.lentSoFar)],
                [t('principalLeft'), money(person.principalOut)],
                [t('vaddiDue'), money(person.vaddiOut)],
                [t('vaddiEachMonth'), money(person.monthly)],
                [t('vaddiReceived'), money(person.vaddiSoFar)],
              ]} />
            </section>
          )}
          <div className="grid justify-items-start gap-3 px-1">
            {loans.length === 0 ? (
              <ConfirmDelete label={t('personDelete')} ask={t('personDeleteAsk')} onDelete={async () => {
                await sure(backend().from('borrowers').delete().eq('id', id))
                if (person.photo) void forgetPhoto(person.photo)
                router.replace('/people')
                await refresh()
                notify(t('personDeleted'))
              }} />
            ) : <Erase person={person} />}
          </div>
        </div>
      </div>
      {editing && <EditPerson person={person} onClose={() => setEditing(false)} />}
    </div>
  )
}

const goes: Key[] = ['eraseGoesName', 'eraseGoesProofs', 'eraseGoesNotes', 'eraseGoesAsked']

/** Removes who someone was from the book for good. What was lent and paid stays, without a name. */
function Erase({ person }: { person: Person }) {
  const { t } = useI18n()
  const { refresh, notify } = useBook()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async () => {
    await sure(backend().rpc('erase_person', { who: person.id, shown_as: t('eraseShownAs') }))
    if (person.photo) void forgetPhoto(person.photo)
    await refresh()
    setOpen(false)
    notify(t('eraseDone'))
  })
  return (
    <>
      <button className="link min-h-8 text-sm text-ink-soft" onClick={() => setOpen(true)}>{t('eraseTitle')}</button>
      {open && (
        <Sheet title={t('eraseNow')} detail={person.name} onClose={() => setOpen(false)}>
          <form onSubmit={onSubmit} className="grid gap-6">
            <div className="grid gap-2">
              <h3 className="font-semibold">{t('eraseGoes')}</h3>
              <ul className="grid list-disc gap-1.5 pl-5">{goes.map((key) => <li key={key}>{t(key)}</li>)}</ul>
            </div>
            <div className="grid gap-2">
              <h3 className="font-semibold">{t('eraseStays')}</h3>
              <p>{t('eraseStaysLine', { name: t('eraseShownAs') })}</p>
            </div>
            {person.running > 0 && <p className="flex items-start gap-2.5 rounded-control bg-late-tint px-4 py-3 leading-snug font-medium text-late"><CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />{t('eraseStillOwes', { count: person.running })}</p>}
            <p className="font-medium">{t('eraseForGood')}</p>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex flex-wrap gap-3">
              <button className="button danger" disabled={busy}>{t('eraseNow')}</button>
              <button type="button" className="button quiet" onClick={() => setOpen(false)}>{t('keepIt')}</button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  )
}
