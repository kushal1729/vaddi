'use client'
import { useEffect, useRef, useState } from 'react'
import { useI18n, type Key } from '@/i18n'
import { backend, insertOnce } from '@/lib/backend'
import type { Doc } from '@/lib/book'
import { fromHex, prepareProof, toHex } from '@/lib/proof-file'
import { useBook } from './book-provider'
import { ConfirmDelete, ownerOf, type Side } from './parts'
import { useSubmit } from './use-submit'

const kinds = {
  promissory_note: 'promissory_note', cheque: 'cheque', agreement: 'agreement',
  gold_receipt: 'gold_receipt', id_proof: 'id_proof', other: 'otherProof',
} satisfies Record<string, Key>
const label = (doc: Doc) => kinds[doc.kind as keyof typeof kinds]

export function Proofs({ side, loanId, documents, usual }: { side: Side; loanId: string; documents: Doc[]; usual: keyof typeof kinds }) {
  const { t, day } = useI18n()
  const { refresh } = useBook()
  const picker = useRef<HTMLInputElement>(null)
  const [viewing, setViewing] = useState<Doc>()
  const { busy, error, run } = useSubmit(async (form) => {
    const file = form.get('file') as File
    if (!file?.size) return
    const { mime, bytes } = await prepareProof(file)
    await insertOnce('documents', {
      id: crypto.randomUUID(), ...ownerOf(side, loanId), kind: String(form.get('kind')),
      file_name: file.name.slice(-200) || 'proof', mime_type: mime, content: toHex(bytes),
    })
    await refresh()
  })
  return (
    <section aria-labelledby="proofs" className="sheet grid gap-4">
      <h2 id="proofs" className="text-2xl font-semibold">{t('proofs')}</h2>
      {documents.length === 0 && <p>{t(side === 'lent' ? 'noProofLent' : 'noProofOwed')}</p>}
      {documents.length > 0 && (
        <ul>
          {documents.map((doc) => (
            <li key={doc.id} className="grid gap-1 border-b border-rule py-3 first:pt-0">
              <span className="flex items-baseline justify-between gap-4">
                <strong className="font-semibold">{t(label(doc))}</strong>
                <button className="link" onClick={() => setViewing(doc)}>{t('view')}</button>
              </span>
              <span className="truncate text-ink-soft">{t('proofLine', { file: doc.file_name, date: day(doc.created_at.slice(0, 10)) })}</span>
              <span>
                <ConfirmDelete label={t('delete')} ask={t('deleteProofAsk')} onDelete={async () => {
                  const { error } = await backend().from('documents').delete().eq('id', doc.id)
                  if (error) throw new Error(error.message)
                  await refresh()
                }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <form className="grid gap-3" onSubmit={(event) => event.preventDefault()}>
        <label className="field">{t('proofType')}
          <select name="kind" defaultValue={usual}>
            {Object.entries(kinds).map(([kind, name]) => <option key={kind} value={kind}>{t(name)}</option>)}
          </select>
        </label>
        <input ref={picker} name="file" type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label={t('addProof')}
          onChange={async (event) => {
            const input = event.currentTarget
            await run(new FormData(input.form!))
            input.value = '' // so the same file can be chosen again after a failure
          }} />
        {error && <p role="alert" className="error">{error}</p>}
        <button type="button" className="button" disabled={busy} onClick={() => picker.current!.click()}>{t(busy ? 'addingProof' : 'addProof')}</button>
      </form>
      {viewing && <Viewer doc={viewing} title={t(label(viewing))} onClose={() => setViewing(undefined)} />}
    </section>
  )
}

/** Fetches the file only when asked, and shows it from memory. */
function Viewer({ doc, title, onClose }: { doc: Doc; title: string; onClose: () => void }) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    dialog.current?.showModal()
    let made: string | undefined
    let gone = false
    void backend().from('documents').select('content').eq('id', doc.id).maybeSingle().then(({ data }) => {
      if (gone) return
      if (!data) return setFailed(true)
      made = URL.createObjectURL(new Blob([fromHex(data.content)], { type: doc.mime_type }))
      setUrl(made)
    })
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [doc])
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={title} className="m-auto max-h-[95dvh] w-[min(60rem,95vw)] rounded-sm bg-page p-4 text-ink">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        <span className="flex items-center gap-5">
          {url && <a className="link" href={url} download={doc.file_name}>{t('download')}</a>}
          <button className="button" onClick={() => dialog.current?.close()}>{t('close')}</button>
        </span>
      </div>
      {failed ? <p role="alert" className="error">{t('loadFailed')}</p>
        : !url ? <p role="status">{t('opening')}</p>
        : doc.mime_type === 'application/pdf' ? <a className="link" href={url} target="_blank">{t('openPdf')}</a>
        // eslint-disable-next-line @next/next/no-img-element -- a private file held in memory; there is nothing to optimise
        : <img src={url} alt={title} className="mx-auto max-w-full" />}
    </dialog>
  )
}
