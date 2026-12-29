'use client'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '@/i18n'
import { loadRaw } from '@/lib/backend'
import { buildBook, type Book } from '@/lib/book'
import { today } from '@/lib/money'

const BookContext = createContext<{ book: Book; refresh: () => Promise<void> } | null>(null)
export const useBook = () => useContext(BookContext)!

/** Loads the whole book once and shares it, so moving between pages is instant. */
export function BookProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [book, setBook] = useState<Book>()
  const [failed, setFailed] = useState(false)
  // Never throws: a payment that saved must not look unsaved because the reload failed.
  const refresh = useCallback(
    () => loadRaw().then((raw) => { setBook(buildBook(raw, today())); setFailed(false) }).catch((e) => { console.error(e); setFailed(true) }),
    [],
  )
  useEffect(() => {
    void refresh()
    // Coming back to the page may mean a new day, or changes made on another device.
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const problem = failed && <p role="alert" className="error">{t('loadFailed')} <button className="link" onClick={refresh}>{t('tryAgain')}</button></p>
  if (!book) return problem || <p role="status">{t('opening')}</p>
  return <BookContext value={{ book, refresh }}>{problem}{children}</BookContext>
}
