'use client'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { NotesField, personHref } from '@/components/parts'
import { PhotoField, type NewPhoto } from '@/components/photo-button'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { languages, Say, useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import type { Person } from '@/lib/book'
import { sure, type Change } from '@/lib/changes'
import { tidyName } from '@/lib/names'
import { photoRow, showWhile } from '@/lib/photo-file'

function Fields({ person }: { person?: Person }) {
  const { t } = useI18n()
  return (
    <>
      <label className="field wide">{t('name')}<input name="name" required maxLength={200} autoComplete="off" defaultValue={person?.name} /></label>
      <label className="field">{t('phoneOptional')}<input name="phone" type="tel" maxLength={20} autoComplete="off" defaultValue={person?.phone ?? ''} /></label>
      <label className="field">{t('personPlace')}<input name="place" maxLength={120} autoComplete="off" defaultValue={person?.place ?? ''} /></label>
      <label className="field wide">{t('personLanguage')}
        <select name="language" defaultValue={person?.language ?? ''}>
          <option value="">{t('personLanguageSame')}</option>
          {Object.entries(languages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
        </select>
      </label>
      <NotesField value={person?.notes} />
    </>
  )
}
function read(form: FormData) {
  const name = tidyName(text(form, 'name'))
  if (!name) throw new Say('enterName')
  return { name, phone: text(form, 'phone') || null, place: text(form, 'place') || null, language: text(form, 'language') || null, notes: text(form, 'notes') || null }
}

export function AddPerson({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const router = useRouter()
  const { record } = useBook()
  const id = useRef(crypto.randomUUID())
  const [photo, setPhoto] = useState<NewPhoto>()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const changes: Change[] = [{ table: 'borrowers', rows: [{ id: id.current, ...read(form) }] }]
    const save = () => record(t('saved'), ...changes)
    if (photo) {
      changes.push({ table: 'photos', rows: [await photoRow(photo.id, id.current, photo.picture)] })
      await showWhile(photo.id, photo.picture, save)
    } else await save()
    router.replace(personHref(id.current))
  })
  return (
    <Sheet title={t('personAdd')} onClose={onClose}>
      <form onSubmit={onSubmit} className="form-grid">
        <div className="wide"><PhotoField photo={photo} onPick={setPhoto} /></div>
        <Fields />
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('personSave')}</button>
      </form>
    </Sheet>
  )
}

export function EditPerson({ person, onClose }: { person: Person; onClose: () => void }) {
  const { t } = useI18n()
  const { refresh, notify } = useBook()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    await sure(backend().from('borrowers').update(read(form)).eq('id', person.id))
    await refresh()
    onClose()
    notify(t('saved'))
  })
  return (
    <Sheet title={t('editDetails')} detail={person.name} onClose={onClose}>
      <form onSubmit={onSubmit} className="form-grid">
        <Fields person={person} />
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('saveChanges')}</button>
      </form>
    </Sheet>
  )
}
