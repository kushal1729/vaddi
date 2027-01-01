'use client'
import { useId, useState, type KeyboardEvent } from 'react'
import { useI18n } from '@/i18n'
import type { Person } from '@/lib/book'
import { tidyName } from '@/lib/names'
import { findPeople } from '@/lib/people'
import { useBook } from './book-provider'
import { Portrait } from './parts'
import { ScoreBadge } from './score'

/** What tells two people with one name apart: their phone and place, or else the numbers of their loans. */
export function useContact() {
  const { t } = useI18n()
  const { lent } = useBook().book
  return (person: Person) => [person.phone, person.place].filter(Boolean).join(', ')
    || lent.filter((loan) => loan.borrower_id === person.id && loan.number).map((loan) => t('loanNumber', { number: loan.number })).join(', ')
    || t('personNoContact')
}

/** Who a loan is for. Typing a name offers everyone in the book it could be; anything else typed is someone new. */
export function PersonPicker({ chosen, onChoose }: { chosen?: Person; onChoose: (person?: Person) => void }) {
  const { t } = useI18n()
  const { people } = useBook().book
  const contact = useContact()
  const list = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [again, setAgain] = useState(false) // after Change, the box takes the focus the button had
  if (chosen) {
    return (
      <div role="group" aria-label={t('borrower')} className="wide grid gap-1.5">
        <span className="font-medium">{t('borrower')}</span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-panel p-4 ring-1 ring-line">
          <Portrait side="lent" name={chosen.name} photo={chosen.photo} />
          <span className="min-w-0 grow basis-28">
            <span className="block text-lg leading-snug font-semibold break-words">{chosen.name}</span>
            <span className="block text-sm break-words text-ink-soft">{contact(chosen)}</span>
            {chosen.loanCount > 0 && <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"><ScoreBadge score={chosen.score} /><span className="optical text-sm text-ink-soft">{t('runningCount', { count: chosen.running })}</span></span>}
          </span>
          <button type="button" className="button quiet" onClick={() => { setAgain(true); onChoose() }}>{t('personChange')}</button>
        </div>
      </div>
    )
  }
  const found = findPeople(people, typed)
  const shown = open && found.length > 0
  const namesake = people.find((person) => tidyName(person.name) === tidyName(typed))
  const hint = namesake ? t('personSameName', { name: namesake.name }) : people.length > 0 && t(typed && !found.length ? 'personIsNew' : 'personPickHint')
  const choose = (person: Person) => { setOpen(false); setTyped(''); onChoose(person) }
  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step && found.length) {
      event.preventDefault()
      setOpen(true)
      setActive((now) => Math.min(Math.max(now + step, 0), found.length - 1))
    } else if (shown && event.key === 'Enter' && found[active]) {
      event.preventDefault()
      choose(found[active])
    } else if (shown && event.key === 'Escape') {
      event.preventDefault() // closes the list, not the whole form
      setOpen(false)
    }
  }
  return (
    <div className="field wide relative">
      <label htmlFor={`${list}-box`}>{t('name')}</label>
      <input id={`${list}-box`} name="name" required maxLength={200} autoComplete="off" autoFocus={again} value={typed}
        role="combobox" aria-expanded={shown} aria-controls={list} aria-autocomplete="list" aria-activedescendant={shown && found[active] ? `${list}-${active}` : undefined} aria-describedby={hint ? `${list}-hint` : undefined}
        onChange={(event) => { setTyped(event.target.value); setActive(-1); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
      {hint && <span id={`${list}-hint`} className="hint">{hint}</span>}
      <ul id={list} role="listbox" aria-label={t('people')} hidden={!shown} className="absolute inset-x-0 top-19 z-10 max-h-80 overflow-y-auto font-normal overscroll-contain rounded-panel bg-surface p-1.5 shadow-xl ring-1 ring-edge">
        {shown && found.map((person, i) => (
          // The box keeps the focus, so a tap here does not close the list before it counts.
          <li key={person.id} id={`${list}-${i}`} role="option" aria-selected={i === active} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(person)}
            ref={i === active ? (row) => row?.scrollIntoView({ block: 'nearest' }) : undefined}
            className="flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 hover:bg-paper aria-selected:bg-paper aria-selected:ring-2 aria-selected:ring-ink aria-selected:ring-inset">
            <Portrait side="lent" name={person.name} photo={person.photo} />
            <span className="min-w-0"><span className="block truncate font-semibold">{person.name}</span><span className="block text-sm leading-snug break-words text-ink-soft">{contact(person)}</span></span>
          </li>
        ))}
      </ul>
    </div>
  )
}
