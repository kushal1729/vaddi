'use client'
import Link from 'next/link'
import { useI18n } from '@/i18n'
import { loadRaw } from '@/lib/backend'
import { saveFile } from '@/lib/save-file'
import { useSubmit } from './use-submit'

/** Shown instead of a page that failed. It uses nothing from the open book, because that may be what failed. */
export default function Broke({ retry }: { retry: () => void }) {
  const { t } = useI18n()
  const copy = useSubmit(async () => saveFile(new Blob([JSON.stringify(await loadRaw(), null, 1)], { type: 'application/json' }), 'vaddi.json'))
  return (
    <div role="alert" className="mx-auto grid w-full max-w-xl justify-items-start gap-5 px-6 py-12">
      <h1 className="text-2xl font-semibold">{t('brokeTitle')}</h1>
      <p className="text-ink-soft">{t('brokeText')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="button" onClick={retry}>{t('tryAgain')}</button>
        <form onSubmit={copy.onSubmit}><button className="button quiet" disabled={copy.busy}>{t('downloadAll')}</button></form>
        <Link href="/support" className="link inline-flex min-h-11 items-center px-2">{t('helpPage')}</Link>
      </div>
      {copy.error && <p className="error">{copy.error}</p>}
    </div>
  )
}
