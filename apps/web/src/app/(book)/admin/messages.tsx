import { Mail } from 'lucide-react'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Choices } from '@/components/parts'
import { useSubmit } from '@/components/use-submit'
import { useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { useAdmin, Waiting } from './use-admin'
import { UserSheet } from './users'

const kinds: Record<string, Key> = { problem: 'helpProblem', idea: 'helpIdea', privacy: 'helpPrivacy', ai_answer: 'reportedAnswer' }

/** What people wrote from the help page, and answers of the AI that they reported. */
export function Messages() {
  const { t, moment } = useI18n()
  const { refresh } = useBook()
  const [state, setState] = useState<'new' | 'handled'>('new')
  const [open, setOpen] = useState<string>()
  const { data, failed, reload } = useAdmin('admin_messages', { handled: state === 'handled' })
  const { busy, error, run } = useSubmit(async (form) => {
    await sure(backend().rpc('admin_act', { action: state === 'new' ? 'message_done' : 'message_open', about: String(form.get('id')) }))
    await Promise.all([reload(), refresh()])
  })
  return (
    <>
      <div className="@container max-w-sm"><Choices name="state" legend="adminMessages" hideLegend options={['new', 'handled']} value={state} onChange={setState} show={(option) => <span className="optical">{t(option === 'new' ? 'messagesNew' : 'messagesHandled')}</span>} /></div>
      {error && <p role="alert" className="error">{error}</p>}
      {!data ? <Waiting failed={failed} reload={reload} /> : data.length === 0 ? <p className="text-ink-soft">{t('noMessages')}</p> : (
        <ul className="grid gap-4">
          {data.filter((message) => (message.handled_at !== null) === (state === 'handled')).map((message) => (
            <li key={message.id} className="panel grid gap-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className={`chip ${message.kind === 'privacy' ? 'late' : ''}`}>{t(kinds[message.kind]!)}</span>
                <span className="text-sm text-ink-soft">{moment(message.created_at)}</span>
              </div>
              <p className="max-w-prose leading-relaxed break-words whitespace-pre-wrap">{message.message}</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line pt-4">
                <button className="link min-w-0 grow truncate text-left" onClick={() => setOpen(message.email)}>{message.name || message.email}</button>
                <a href={`mailto:${encodeURIComponent(message.email)}?subject=Vaddi`} className="button quiet"><Mail aria-hidden size={18} />{t('answerByEmail')}</a>
                <button className="button quiet" disabled={busy} onClick={() => { const form = new FormData(); form.set('id', message.id); void run(form) }}>{t(state === 'new' ? 'markHandled' : 'openAgain')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open && <UserSheet id={open} changed={reload} onClose={() => setOpen(undefined)} />}
    </>
  )
}

/** Everything admins did, newest first. Nobody can change it. */
export function Log() {
  const { t, moment } = useI18n()
  const { data, failed, reload } = useAdmin('admin_history')
  if (!data) return <Waiting failed={failed} reload={reload} />
  if (data.length === 0) return <p className="text-ink-soft">{t('logEmpty')}</p>
  return (
    <ul className="panel divide-y divide-line py-1! sm:py-2!">
      {data.map(({ id, action, created_at, admin, about }) => (
        <li key={id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-3">
          <span className="min-w-0 font-medium break-words">{t(`did_${action}` as Key, { about: about ?? t('deletedAccount') })}</span>
          <span className="text-sm text-ink-soft">{t('logLine', { admin: admin ?? t('deletedAccount'), when: moment(created_at) })}</span>
        </li>
      ))}
    </ul>
  )
}
