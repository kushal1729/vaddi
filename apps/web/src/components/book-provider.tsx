'use client'
import { CircleCheck } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { loadRaw } from '@/lib/backend'
import { buildBook, type Book } from '@/lib/book'
import { today } from '@/lib/money'

type State = { book?: Book; failed: boolean; refresh: () => Promise<void>; notify: (message: string) => void; signOut: (notice?: 'accountDeleted') => Promise<void> }
const BookContext = createContext<State | null>(null)
export const useBookState = () => useContext(BookContext)!
/** For pages: the shell shows them only once the book is open. */
export const useBook = () => useBookState() as State & { book: Book }

/** Loads the whole book once and shares it, so moving between pages is instant. */
export function BookProvider({ children, signOut }: { children: ReactNode; signOut: State['signOut'] }) {
  const [book, setBook] = useState<Book>()
  const [failed, setFailed] = useState(false)
  const [toast, setToast] = useState<{ message: string }>()
  // Never throws: a payment that saved must not look unsaved because the reload failed.
  const refresh = useCallback(
    () => loadRaw().then((raw) => { setBook(buildBook(raw, today())); setFailed(false) }).catch((e) => { console.error(e); setFailed(true) }),
    [],
  )
  const notify = useCallback((message: string) => setToast({ message }), [])
  useEffect(() => {
    void refresh()
    // Coming back to the page may mean a new day, or changes made on another device.
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 5000)
    return () => clearTimeout(timer)
  }, [toast])
  return (
    <BookContext value={{ book, failed, refresh, notify, signOut }}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-28 z-30 grid justify-items-center lg:bottom-8">
        {toast && <p className="toast flex items-center gap-2.5 rounded-control bg-vault px-4 py-3 font-medium text-white shadow-xl ring-1 ring-white/10"><CircleCheck aria-hidden size={20} className="shrink-0 text-gold" /> <span className="optical">{toast.message}</span></p>}
      </div>
    </BookContext>
  )
}
