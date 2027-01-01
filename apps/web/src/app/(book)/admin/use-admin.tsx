import { useCallback, useEffect, useRef, useState } from 'react'
import type { Json } from '@/db.types'
import { useI18n } from '@/i18n'
import { backend } from '@/lib/backend'

type Answer = {
  admin_overview: {
    people: { total: number; unconfirmed: number; week: number; month: number }
    active: { today: number; week: number; month: number }
    kept: { of: number; back: number }
    pro: { on: number; waiting: number }
    messages: number
    books: { people: number; loans: number; bank_loans: number; entries: number; files: number; bytes: number }
    features: { assistant: number; own_key: number; connected: number; alerts: number; proofs: number; photos: number; phone: number }
    versions: { app: AppKind; version: string; people: number }[]
    apps: Partial<Record<AppKind, number>>
    languages: Record<string, number>
    countries: { country: string; people: number }[]
    days: { day: string; joined: number; active: number; entries: number; questions: number }[]
  }
  admin_users: { total: number; users: User[] }
  admin_ai: {
    days: { day: string; questions: number; voice: number; own: number; tokens: number; unanswered: number }[]
    people: { id: string; name: string; email: string; questions: number; voice: number; own: number; today: number; tokens: number; last: string }[]
  }
  admin_messages: { id: string; kind: string; message: string; created_at: string; handled_at: string | null; name: string; email: string }[]
  admin_history: { id: number; action: string; created_at: string; admin: string | null; about: string | null }[]
}
export type AppKind = 'web' | 'android' | 'iphone'
export type User = {
  id: string; name: string; email: string; confirmed: boolean; joined: string; phone: string | null; pro: 'on' | 'waiting' | 'refused' | null; requested_at: string | null
  admin: boolean; suspended: boolean; seen: string | null; people: number; loans: number; bank_loans: number; entries: number; files: number; bytes: number; questions: number; questions_month: number
}

/** One question to the database, which answers admins only. What was there stays on the screen until the new answer has come. */
export function useAdmin<Name extends keyof Answer>(name: Name, args: Record<string, string | number | boolean> = {}) {
  const [data, setData] = useState<Answer[Name]>()
  const [failed, setFailed] = useState(false)
  const turn = useRef(0) // an old answer that comes late is dropped
  const asked = JSON.stringify(args)
  const reload = useCallback(async () => {
    const mine = ++turn.current
    const answer: { data: Json; error: unknown } = await backend().rpc(name, JSON.parse(asked))
    if (mine !== turn.current) return
    setFailed(Boolean(answer.error))
    if (answer.error) console.error(answer.error)
    else setData(answer.data as Answer[Name])
  }, [name, asked])
  useEffect(() => { void Promise.resolve().then(reload) }, [reload])
  return { data, failed, reload }
}

/** While an answer is on its way, or when it did not come. */
export function Waiting({ failed, reload }: { failed: boolean; reload: () => Promise<void> }) {
  const { t } = useI18n()
  if (!failed) return <p role="status" className="text-ink-soft">{t('opening')}</p>
  return <div role="alert" className="grid justify-items-start gap-4"><p className="error">{t('offline')}</p><button className="button" onClick={() => void reload()}>{t('tryAgain')}</button></div>
}
