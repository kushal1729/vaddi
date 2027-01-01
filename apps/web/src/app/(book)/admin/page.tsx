'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'
import { useBook } from '@/components/book-provider'
import { Heading } from '@/components/parts'
import { useI18n, type Key } from '@/i18n'
import { inApp } from '@/lib/native'
import { AiUse } from './ai'
import { Log, Messages } from './messages'
import { Overview } from './overview'
import { Requests, Users } from './users'

const parts = {
  overview: { label: 'adminOverview', show: Overview },
  requests: { label: 'adminRequests', show: Requests },
  users: { label: 'adminUsers', show: Users },
  ai: { label: 'adminAi', show: AiUse },
  messages: { label: 'adminMessages', show: Messages },
  log: { label: 'adminLog', show: Log },
} satisfies Record<string, { label: Key; show: () => ReactNode }>
type Part = keyof typeof parts

/** For whoever runs the app. The database checks again that it is an admin who asks, whatever this page shows. */
export default function Admin() {
  const { t } = useI18n()
  const { admin } = useBook().book.account
  const asked = useSearchParams().get('part')
  if (inApp || admin === null) return <p>{t('adminOnly')}</p>
  const part = asked && Object.hasOwn(parts, asked) ? (asked as Part) : 'overview'
  const Open = parts[part].show
  return (
    <>
      <Heading title={t('admin')} detail={t('adminAbout')} />
      <nav aria-label={t('admin')} className="grid grid-cols-3 rounded-control bg-surface p-1 ring-1 ring-line @3xl:flex @3xl:justify-self-start">
        {(Object.keys(parts) as Part[]).map((name) => (
          <Link key={name} replace scroll={false} href={`/admin?part=${name}`} aria-current={name === part ? 'page' : undefined} className="flex min-h-10 items-center justify-center rounded-md px-2 py-1 text-center leading-tight font-medium text-ink-soft transition-colors hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-surface @3xl:px-4">
            <span className="optical min-w-0 break-words hyphens-auto">{t(parts[name].label)}</span>
          </Link>
        ))}
      </nav>
      <Open />
    </>
  )
}
