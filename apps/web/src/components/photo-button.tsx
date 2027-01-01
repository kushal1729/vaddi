'use client'
import { Camera, UserRound } from 'lucide-react'
import { useRef, useState } from 'react'
import { useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { forgetPhoto, photoRow, preparePhoto, showWhile } from '@/lib/photo-file'
import { useBook } from './book-provider'
import { Portrait } from './parts'
import { Sheet } from './sheet'
import { usePhoto } from './use-photo'
import { useSubmit } from './use-submit'

const round = 'group relative shrink-0 cursor-pointer rounded-full disabled:cursor-wait disabled:opacity-60'
const badge = <span aria-hidden className="absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full bg-ink text-surface ring-2 ring-paper transition-colors group-hover:bg-ink-lift"><Camera size={15} /></span>

/** Chooses one picture. The phone itself offers its camera or its gallery, so the app asks for no permission. */
function usePicker(onPick: (picture: Blob) => Promise<void> | void) {
  const { t } = useI18n()
  const box = useRef<HTMLInputElement>(null)
  const { busy, error, run } = useSubmit(async () => {
    const file = box.current!.files![0]
    if (file) await onPick(await preparePhoto(file))
  })
  const input = (
    <input ref={box} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label={t('photoChoose')}
      onChange={async (event) => {
        const picked = event.currentTarget
        await run(new FormData())
        picked.value = '' // so the same picture can be chosen again after a failure
      }} />
  )
  return { busy, error, input, choose: () => box.current!.click() }
}

/** Someone's picture. Tap it to add one, or to see it large, change it or remove it. Without a person it is the owner's own. */
export function PhotoButton({ personId, name, photo }: { personId: string | null; name: string; photo?: string }) {
  const { t } = useI18n()
  const { record, refresh, notify } = useBook()
  const [open, setOpen] = useState(false)
  const url = usePhoto(photo)
  async function clear() {
    const mine = backend().from('photos').delete()
    await sure(personId ? mine.eq('borrower_id', personId) : mine.is('borrower_id', null))
    if (photo) void forgetPhoto(photo)
  }
  const { busy, error, input, choose } = usePicker(async (picture) => {
    const id = crypto.randomUUID()
    const row = await photoRow(id, personId, picture)
    if (photo) await clear()
    await showWhile(id, picture, () => record(t('photoSaved'), { table: 'photos', rows: [row] }))
    setOpen(false)
  })
  const remove = useSubmit(async () => {
    await clear()
    await refresh()
    setOpen(false)
    notify(t('photoRemoved'))
  })
  const label = personId ? t(photo ? 'photoChangeOf' : 'photoAddOf', { name }) : t(photo ? 'photoChangeOwn' : 'photoAddOwn')
  const problem = (error ?? remove.error) && <p role="alert" className="error max-w-64 text-sm">{error ?? remove.error}</p>
  return (
    <div className="grid shrink-0 justify-items-start gap-2">
      {input}
      <button type="button" className={round} aria-label={label} disabled={busy} onClick={() => (photo ? setOpen(true) : choose())}>
        <Portrait side={personId ? 'lent' : undefined} name={name} photo={photo} huge />{badge}
      </button>
      {!open && problem}
      {open && (
        <Sheet title={personId ? name : t('photoOwn')} onClose={() => setOpen(false)}>
          <form onSubmit={remove.onSubmit} className="grid justify-items-center gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private picture held in memory; there is nothing to optimise */}
            {url && <img src={url} alt={personId ? name : t('photoOwn')} className="aspect-square w-full max-w-80 rounded-panel object-cover" />}
            {problem}
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="button" disabled={busy} onClick={choose}>{t('photoChange')}</button>
              <button className="button quiet text-owe!" disabled={remove.busy}>{t('photoRemove')}</button>
            </div>
          </form>
        </Sheet>
      )}
    </div>
  )
}

/** A picture for someone who is not saved yet. Its id is made here, so trying the save again does not add it twice. */
export type NewPhoto = { id: string; picture: Blob; url: string }
export function PhotoField({ photo, onPick }: { photo?: NewPhoto; onPick: (photo: NewPhoto) => void }) {
  const { t } = useI18n()
  const { busy, error, input, choose } = usePicker((picture) => onPick({ id: crypto.randomUUID(), picture, url: URL.createObjectURL(picture) }))
  return (
    <div className="flex items-center gap-4">
      {input}
      <button type="button" className={round} aria-label={t(photo ? 'photoChange' : 'photoAdd')} disabled={busy} onClick={choose}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private picture held in memory; there is nothing to optimise */}
        {photo ? <img src={photo.url} alt={''} className="size-16 rounded-full object-cover ring-1 ring-line" />
          : <span className="grid size-16 place-items-center rounded-full bg-paper text-ink-soft ring-1 ring-line"><UserRound aria-hidden size={26} /></span>}
        {badge}
      </button>
      <div className="min-w-0">
        <p className="font-medium">{t('photoOptional')}</p>
        {error ? <p role="alert" className="error text-sm">{error}</p> : <p className="hint">{t('photoHint')}</p>}
      </div>
    </div>
  )
}
