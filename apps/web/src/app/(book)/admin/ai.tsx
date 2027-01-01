import { useState } from 'react'
import { DayChart } from '@/components/charts'
import { Stat } from '@/components/parts'
import { useI18n } from '@/i18n'
import { formatCount } from '@/lib/money'
import { useAdmin, Waiting } from './use-admin'
import { UserSheet } from './users'

export function AiUse() {
  const { t, day } = useI18n()
  const { data, failed, reload } = useAdmin('admin_ai')
  const [open, setOpen] = useState<string>()
  if (!data) return <Waiting failed={failed} reload={reload} />
  const { days, people } = data
  const sum = (of: 'questions' | 'voice' | 'own' | 'tokens' | 'unanswered') => days.reduce((total, d) => total + d[of], 0)
  const now = days.at(-1)!
  const columns = ['oursColumn', 'voiceColumn', 'ownColumn', 'todayColumn', 'tokensColumn'] as const
  return (
    <>
      <dl className="panel grid gap-x-6 gap-y-6 @xs:grid-cols-2 @3xl:grid-cols-4">
        <Stat label={t('questionsToday')} value={formatCount(now.questions + now.own)}>{t('questions30More', { own: formatCount(now.own) })}</Stat>
        <Stat label={t('questions30')} value={formatCount(sum('questions') + sum('own'))}>{t('questions30More', { own: formatCount(sum('own')) })}</Stat>
        <Stat label={t('tokens30')} value={formatCount(sum('tokens'))}>{t('tokens30More')}</Stat>
        <Stat label={t('unanswered')} value={formatCount(sum('unanswered'))}>{t('unansweredMore', { all: formatCount(sum('questions') + sum('voice') + sum('own')) })}</Stat>
      </dl>
      <div className="grid gap-6 @3xl/page:grid-cols-2">
        <DayChart title={t('byDayQuestions')} days={days.map((d) => ({ day: d.day, count: d.questions + d.own }))} />
        <DayChart title={t('byDayTokens')} days={days.map((d) => ({ day: d.day, count: d.tokens }))} />
      </div>
      <section aria-labelledby="asks" className="panel grid gap-4">
        <h2 id="asks" className="panel-title">{t('whoAsks')}</h2>
        {people.length === 0 ? <p className="text-ink-soft">{t('nobodyAsked')}</p> : (
          <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
            <table className="w-full min-w-2xl">
              <thead>
                <tr className="border-b border-line text-left text-sm text-ink-soft">
                  <th className="py-2 pr-4 font-medium">{t('userColumn')}</th>
                  {columns.map((name) => <th key={name} className="px-3 py-2 text-right font-medium">{t(name)}</th>)}
                  <th className="py-2 pl-3 text-right font-medium">{t('lastAsked')}</th>
                </tr>
              </thead>
              <tbody>
                {people.map((who) => (
                  <tr key={who.id} className="border-b border-line last:border-0">
                    <th scope="row" className="max-w-56 py-3 pr-4 text-left font-normal"><button className="link block max-w-full truncate" onClick={() => setOpen(who.id)}>{who.name || who.email}</button><span className="block truncate text-sm text-ink-soft">{who.email}</span></th>
                    {[who.questions, who.voice, who.own, who.today, who.tokens].map((count, i) => <td key={columns[i]} className="px-3 py-3 text-right tabular-nums">{formatCount(count)}</td>)}
                    <td className="py-3 pl-3 text-right whitespace-nowrap">{day(who.last)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {open && <UserSheet id={open} changed={reload} onClose={() => setOpen(undefined)} />}
    </>
  )
}
