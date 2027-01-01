'use client'
import { CircleCheck } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Say, useI18n } from '@/i18n'
import { Failed, loadRaw, rememberedOwner, type Owner } from '@/lib/backend'
import { buildBook, type Book, type Raw } from '@/lib/book'
import { lockForSample, save, sendWaiting, waitingFor, withWaiting, type Change, type Waiting } from '@/lib/changes'
import { dropPhotos, keep, recall } from '@/lib/device-store'
import { guessPlace, setPlace, today } from '@/lib/place'
import { countVisit } from '@/lib/visits'

type Copy = { owner: string; at: string; raw: Raw }
type State = {
  owner: Owner
  book?: Book
  at?: string // when this copy of the book was read
  trouble?: 'offline' | 'failed' | 'unreadable'
  waiting: Waiting[] // made here and not on the server yet, or refused by it
  refresh: () => Promise<void>
  /** Saves new rows, shows them at once, and says so. Without a connection they wait on this device. */
  record: (message: string, ...changes: Change[]) => Promise<void>
  notify: (message: string) => void
  signOut: (notice?: 'accountDeleted') => Promise<void>
  renamed: (name: string) => void
  sample?: true // a visitor is looking around a made-up book
}
const BookContext = createContext<State | null>(null)
export const useBookState = () => useContext(BookContext)!
/** For pages: the shell shows them only once the book is open. */
export const useBook = () => useBookState() as State & { book: Book }

let turn = 0 // reloads are counted, so that a slow old answer never replaces a newer one

/** Building reads the lender's own currency and calendar, so they are set first. Nothing comes back when the book cannot be read. */
function build(raw: Raw, waiting: Waiting[], owner: string, now: number) {
  setPlace(raw.lender ?? guessPlace())
  const day = today(undefined, now)
  // One bad entry on this device must not lock its owner out of the whole book, so it is tried again without them.
  for (const unsent of [waiting.filter((item) => !item.problem), []]) {
    try {
      return buildBook(withWaiting(raw, unsent, owner), day)
    } catch (e) {
      console.error(e)
    }
  }
}

/** Loads the whole book once and shares it, so moving between pages is instant. The last copy stays on the device and opens first. */
export function BookProvider({ owner, onSessionEnded, signOut, renamed, children }: { owner: Owner; onSessionEnded: () => void; children: ReactNode } & Pick<State, 'signOut' | 'renamed'>) {
  const { t, lang } = useI18n()
  const [copy, setCopy] = useState<Copy>()
  const [waiting, setWaiting] = useState<Waiting[]>([])
  const [trouble, setTrouble] = useState<State['trouble']>()
  const [now, setNow] = useState(Date.now) // looked at again on every reload, so the book moves on after midnight
  const { toast, notify } = useToast()

  // Never throws: a payment that saved must not look unsaved because the reload failed.
  const refresh = useCallback(async () => {
    const mine = ++turn
    try {
      await sendWaiting(owner.id)
      const next = { owner: owner.id, at: new Date().toISOString(), raw: await loadRaw() }
      const left = await waitingFor(owner.id)
      if (mine !== turn) return // a newer one is on its way
      setCopy(next)
      setNow(Date.now())
      setWaiting(left)
      setTrouble(undefined)
      if (rememberedOwner()?.id === owner.id) void keep('book', next) // not after a sign-out that happened meanwhile
      void dropPhotos(new Set(next.raw.photos.map((photo) => photo.id)))
    } catch (e) {
      const status = e instanceof Failed ? e.status : undefined
      if (status === 401) onSessionEnded()
      if (status !== 0) console.error(e)
      setNow(Date.now())
      setTrouble(status === 0 ? 'offline' : 'failed')
      setWaiting(await waitingFor(owner.id).catch(() => []))
    }
  }, [owner.id, onSessionEnded])

  const record = useCallback(async (message: string, ...changes: Change[]) => {
    const state = await save(owner.id, changes)
    if (state === 'saved') setCopy((now) => now && { ...now, raw: withWaiting(now.raw, changes, owner.id, true) })
    else {
      setWaiting(await waitingFor(owner.id))
      void navigator.storage?.persist?.() // ask the browser not to clear what is not sent yet
    }
    notify(state === 'saved' ? message : t('savedHere'))
    void refresh()
  }, [owner.id, notify, refresh, t])

  useEffect(() => {
    void recall<Copy>('book').then((kept) => { if (kept?.owner === owner.id) setCopy((now) => now ?? kept) })
    void Promise.resolve().then(refresh)
    // Coming back to the page may mean a new day, a connection, or changes made on another device.
    const onReturn = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('online', onReturn)
    }
  }, [owner.id, refresh])
  const unsent = waiting.some((item) => !item.problem)
  useEffect(() => {
    if (!unsent) return
    const timer = setInterval(() => void refresh(), 30_000)
    return () => clearInterval(timer)
  }, [unsent, refresh])

  const book = useMemo(() => copy && build(copy.raw, waiting, owner.id, now), [copy, waiting, owner.id, now])
  const day = book?.today
  useEffect(() => { if (day && !trouble) void countVisit(owner.id, day, lang) }, [owner.id, day, trouble, lang])
  const state = useMemo(() => ({ owner, book, at: copy?.at, trouble: copy && !book ? 'unreadable' as const : trouble, waiting, refresh, record, notify, signOut, renamed }), [owner, book, copy, trouble, waiting, refresh, record, notify, signOut, renamed])
  return (
    <BookContext value={state}>
      {children}
      {toast}
    </BookContext>
  )
}

/** A made-up book for visitors. It lives in memory: nothing is sent, and nothing is kept on the device. */
export function SampleProvider({ leave, children }: { leave: () => void; children: ReactNode }) {
  const [raw, setRaw] = useState<Raw>()
  const [now] = useState(Date.now)
  const { toast, notify } = useToast()
  useEffect(() => {
    lockForSample(true)
    void import('@/lib/demo-book').then(({ demoRaw }) => setRaw(demoRaw(guessPlace())))
    return () => lockForSample(false)
  }, [])
  const state = useMemo((): State => ({
    owner: { id: 'me', name: '', email: '' }, book: raw && build(raw, [], 'me', now), waiting: [], sample: true, notify,
    refresh: async () => {},
    renamed: () => {},
    signOut: async () => leave(),
    async record(message, ...changes) {
      if (changes.some(({ table }) => table === 'documents' || table === 'photos')) throw new Say('sampleOnly') // files are fetched from the server when opened
      setRaw((now) => now && withWaiting(now, changes, 'me', true))
      notify(message)
    },
  }), [raw, now, notify, leave])
  return <BookContext value={state}>{children}{toast}</BookContext>
}

/** One short message at a time, above everything, gone after a few seconds. */
function useToast() {
  const [message, setMessage] = useState<{ text: string }>()
  const notify = useCallback((text: string) => setMessage({ text }), [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), 5000)
    return () => clearTimeout(timer)
  }, [message])
  const toast = (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-28 z-30 grid justify-items-center lg:bottom-8 print:hidden">
      {message && <p className="toast flex items-center gap-2.5 rounded-control bg-vault px-4 py-3 font-medium text-white shadow-xl ring-1 ring-white/10"><CircleCheck aria-hidden size={20} className="shrink-0 text-gold" /> <span className="optical">{message.text}</span></p>}
    </div>
  )
  return { toast, notify }
}
