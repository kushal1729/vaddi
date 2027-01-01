'use client'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useI18n } from '@/i18n'

/** A modal panel. The browser's own dialog traps focus, closes on Escape and returns focus afterwards. */
export function Sheet({ title, detail, actions, wide, onClose, children }: { title: string; detail?: string; actions?: ReactNode; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!dialog.current!.open) dialog.current!.showModal() }, [])
  return (
    <dialog ref={dialog} aria-label={title} onClose={onClose} className={`sheet ${wide ? 'wide' : ''}`}>
      <div className="flex items-center gap-3 border-b border-line pt-5 pr-3 pb-4 pl-5 sm:pl-8">
        <div className="min-w-0 grow">
          <h2 className="text-xl leading-snug font-semibold break-words">{title}</h2>
          {detail && <p className="break-words text-ink-soft">{detail}</p>}
        </div>
        {actions}
        <button type="button" className="icon-button" aria-label={t('close')} onClick={() => dialog.current!.close()}><X aria-hidden /></button>
      </div>
      <div className="grow overflow-y-auto overscroll-contain px-5 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-8">{children}</div>
    </dialog>
  )
}
