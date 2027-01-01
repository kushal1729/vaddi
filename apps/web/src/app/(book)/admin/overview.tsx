import { ChevronRight, CircleAlert, CircleCheck } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { callServer } from '@/components/ai-access'
import { useBook } from '@/components/book-provider'
import { DayChart } from '@/components/charts'
import { Bar, Facts, Stat } from '@/components/parts'
import { languages, useI18n, type Key } from '@/i18n'
import type { Needs } from '@/app/api/admin/route'
import { formatCount, formatSize } from '@/lib/money'
import { useAdmin, type AppKind, Waiting } from './use-admin'

const needs: Record<Needs, Key> = { assistant: 'needsAssistant', alerts: 'needsAlerts', operator: 'needsOperator' }
const apps: Record<AppKind, Key> = { web: 'onWebsite', android: 'onAndroid', iphone: 'onIphone' }
const features = { assistant: 'usesAssistant', proofs: 'usesProofs', alerts: 'usesAlerts', phone: 'usesPhone', photos: 'usesPhotos', own_key: 'usesOwnKey', connected: 'usesConnected' } as const satisfies Record<string, Key>

export function Overview() {
  const { t, lang } = useI18n()
  const { book } = useBook()
  const { data, failed, reload } = useAdmin('admin_overview', { zone: book.lender?.time_zone ?? 'UTC' })
  const [missing, setMissing] = useState<Needs[]>([])
  useEffect(() => {
    void callServer('/api/admin', {}).then((answer) => answer.json()).then((body) => setMissing(body.missing ?? [])).catch(console.error)
  }, [])
  if (!data) return <Waiting failed={failed} reload={reload} />
  const { people, active, kept, pro, books, days } = data
  const waiting = ([['requests', 'adminRequests', pro.waiting], ['messages', 'adminMessages', data.messages]] as const).filter(([, , count]) => count > 0)
  const used = Object.entries(features).map(([name, label]) => [label, data.features[name as keyof typeof features]] as const).sort((a, b) => b[1] - a[1])
  const countryNames = new Intl.DisplayNames([lang], { type: 'region' })
  const count = (of: 'active' | 'joined' | 'entries' | 'questions') => days.map((d) => ({ day: d.day, count: d[of] }))
  return (
    <>
      <section aria-labelledby="waiting" className="panel grid gap-3">
        <h2 id="waiting" className="panel-title">{t('waitingForYou')}</h2>
        {waiting.length === 0 && <p className="flex items-center gap-2 text-ink-soft"><CircleCheck aria-hidden size={18} className="shrink-0" />{t('nothingWaiting')}</p>}
        {waiting.length > 0 && (
          <ul className="divide-y divide-line">
            {waiting.map(([part, label, count]) => (
              <li key={part}>
                <Link href={`/admin?part=${part}`} className="group -mx-3 flex min-h-12 items-center gap-4 rounded-control px-3 font-medium transition-colors hover:bg-paper">
                  <span className="optical grow">{t(label)}</span><span className="figure optical">{formatCount(count)}</span><ChevronRight aria-hidden size={18} className="text-edge" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {missing.length > 0 && (
          <div className="mt-2 grid gap-2 rounded-control bg-late-tint p-4 text-late">
            <h3 className="flex items-center gap-2 font-semibold"><CircleAlert aria-hidden size={18} className="shrink-0" />{t('notSetUp')}</h3>
            <ul className="grid gap-1">{missing.map((name) => <li key={name}>{t(needs[name])}</li>)}</ul>
          </div>
        )}
      </section>

      <dl className="panel grid gap-x-6 gap-y-6 @xs:grid-cols-2 @3xl:grid-cols-4">
        <Stat label={t('accountsTotal')} value={formatCount(people.total)}>{t('accountsNew', { week: formatCount(people.week), month: formatCount(people.month) })}</Stat>
        <Stat label={t('openedToday')} value={formatCount(active.today)}>{t('openedMore', { week: formatCount(active.week), month: formatCount(active.month) })}</Stat>
        <Stat label={t('cameBack')} value={formatCount(kept.back)}>{t('cameBackOf', { of: formatCount(kept.of) })}</Stat>
        <Stat label={t('withPro')} value={formatCount(pro.on)}>{t('withProMore', { count: formatCount(pro.waiting) })}</Stat>
      </dl>

      <div className="grid gap-6 @3xl/page:grid-cols-2">
        <DayChart title={t('byDayActive')} days={count('active')} />
        <DayChart title={t('byDayJoined')} days={count('joined')} />
        <DayChart title={t('byDayEntries')} days={count('entries')} />
        <DayChart title={t('byDayQuestions')} days={count('questions')} />
      </div>

      <div className="grid items-start gap-6 @3xl/page:grid-cols-2">
        <section aria-labelledby="features" className="panel grid gap-5">
          <h2 id="features" className="panel-title">{t('whatPeopleUse')}</h2>
          <ul className="grid gap-4">
            {used.map(([label, count]) => (
              <li key={label} className="grid gap-1.5">
                <span className="flex items-baseline justify-between gap-4"><span>{t(label)}</span><span className="font-semibold tabular-nums">{formatCount(count)}</span></span>
                <Bar done={count} total={people.total} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="books" className="panel grid gap-5">
          <h2 id="books" className="panel-title">{t('allBooks')}</h2>
          <Facts rows={[
            [t('peopleInBooks'), formatCount(books.people)], [t('loansInBooks'), formatCount(books.loans)], [t('bankLoansInBooks'), formatCount(books.bank_loans)],
            [t('entriesInBooks'), formatCount(books.entries)], [t('filesInBooks'), t('filesWithSize', { count: formatCount(books.files), size: formatSize(books.bytes) })], [t('onlyUnconfirmed'), formatCount(people.unconfirmed)],
          ]} />
        </section>
        <section aria-labelledby="opened" className="panel grid gap-5">
          <h2 id="opened" className="panel-title">{t('howTheyOpen')}</h2>
          <Facts rows={[
            ...(Object.keys(apps) as AppKind[]).map((app): [string, string] => [t(apps[app]), formatCount(data.apps[app] ?? 0)]),
            ...Object.entries(languages).map(([code, name]): [string, string] => [name, formatCount(data.languages[code] ?? 0)]),
          ]} />
          {data.versions.length > 0 && <><h3 className="font-semibold">{t('appVersions')}</h3><Facts rows={data.versions.map(({ app, version, people }) => [t('versionOn', { app: t(apps[app]), version }), formatCount(people)])} /></>}
        </section>
        {data.countries.length > 0 && (
          <section aria-labelledby="countries" className="panel grid gap-5">
            <h2 id="countries" className="panel-title">{t('countriesTop')}</h2>
            <Facts rows={data.countries.map(({ country, people }) => [countryNames.of(country) ?? country, formatCount(people)])} />
          </section>
        )}
      </div>
    </>
  )
}
