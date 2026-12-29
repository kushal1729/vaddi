'use client'
import { Camera, FileText, Image as Picture } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n, type Key } from '@/i18n'
import { backend, insertOnce } from '@/lib/backend'
import type { Doc } from '@/lib/book'
import { fromHex, prepareProof, toHex } from '@/lib/proof-file'
import { useBook } from './book-provider'
import { ConfirmDelete, ownerOf, type Side } from './parts'
import { Sheet } from './sheet'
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
    <section aria-labelledby="proofs" className="panel grid gap-5">
      <h2 id="proofs" className="panel-title">{t('proofs')}</h2>
      {documents.length === 0 && <p className="text-ink-soft">{t(side === 'lent' ? 'noProofLent' : 'noProofOwed')}</p>}
      {documents.length > 0 && (
        <ul className="divide-y divide-line">
          {documents.map((doc) => (
            <li key={doc.id} data-side={side} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 py-3 first:pt-0">
              <span aria-hidden className="grid size-11 place-items-center rounded-control bg-tint text-side">{doc.mime_type === 'application/pdf' ? <FileText size={20} /> : <Picture size={20} />}</span>
              <span className="min-w-0"><strong className="block font-semibold">{t(label(doc))}</strong><span className="block truncate text-sm text-ink-soft">{t('proofLine', { file: doc.file_name, date: day(doc.created_at.slice(0, 10)) })}</span></span>
              <button className="button quiet" onClick={() => setViewing(doc)}>{t('view')}</button>
              <span className="col-span-2 col-start-2">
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
        <button type="button" className="button quiet" disabled={busy} onClick={() => picker.current!.click()}>{!busy && <Camera aria-hidden size={18} />}{t(busy ? 'addingProof' : 'addProof')}</button>
      </form>
      {viewing && <Viewer doc={viewing} title={t(label(viewing))} onClose={() => setViewing(undefined)} />}
    </section>
  )
}

/** Fetches the file only when asked, and shows it from memory. */
function Viewer({ doc, title, onClose }: { doc: Doc; title: string; onClose: () => void }) {
  const { t } = useI18n()
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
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
    <Sheet wide title={title} onClose={onClose} actions={url && <a className="button quiet" href={url} download={doc.file_name}>{t('download')}</a>}>
      {failed ? <p role="alert" className="error">{t('loadFailed')}</p>
        : !url ? <p role="status">{t('opening')}</p>
        : doc.mime_type === 'application/pdf' ? <a className="button" href={url} target="_blank">{t('openPdf')}</a>
        // eslint-disable-next-line @next/next/no-img-element -- a private file held in memory; there is nothing to optimise
        : <img src={url} alt={title} className="mx-auto max-w-full rounded-control" />}
    </Sheet>
  )
}
