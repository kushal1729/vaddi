import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { callServer } from '@/components/ai-access'
import { useBook } from '@/components/book-provider'
import { ConfirmDelete, Facts, Portrait, SearchBox } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { formatCount, formatSize } from '@/lib/money'
import { useAdmin, type User, Waiting } from './use-admin'

const PAGE = 50 // what the database gives at once
const states = { all: 'filterAll', waiting: 'onlyWaiting', pro: 'onlyPro', admins: 'onlyAdmins', suspended: 'onlySuspended', unconfirmed: 'onlyUnconfirmed' } as const satisfies Record<string, Key>
type State = keyof typeof states

/** Every account, newest first. */
export function Users() {
  const { t, day } = useI18n()
  const [typed, setTyped] = useState('')
  const [asked, setAsked] = useState({ find: '', state: 'all' as State, page: 0 })
  const [open, setOpen] = useState<string>()
  const { data, failed, reload } = useAdmin('admin_users', asked)
  useEffect(() => { // once the typing stops
    const timer = setTimeout(() => setAsked((now) => (now.find === typed.trim() ? now : { ...now, find: typed.trim(), page: 0 })), 300)
    return () => clearTimeout(timer)
  }, [typed])
  const from = asked.page * PAGE
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <SearchBox label={t('findUser')} value={typed} onChange={setTyped} className="grow basis-64 @2xl:max-w-sm" />
        <label className="field grow basis-48 @2xl:max-w-60"><span className="sr-only">{t('whichUsers')}</span>
          <select value={asked.state} onChange={(e) => setAsked({ ...asked, state: e.target.value as State, page: 0 })}>{Object.entries(states).map(([state, label]) => <option key={state} value={state}>{t(label)}</option>)}</select>
        </label>
      </div>
      {!data ? <Waiting failed={failed} reload={reload} /> : data.users.length === 0 ? <p role="status" className="text-ink-soft">{t('noUsers')}</p> : (
        <div className="grid gap-4">
          <ul className="panel divide-y divide-line py-0! sm:py-0!">
            {data.users.map((user) => (
              <li key={user.id}>
                <button onClick={() => setOpen(user.id)} className="group -mx-5 grid w-[calc(100%+2.5rem)] cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left transition-colors hover:bg-paper sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 @2xl:grid-cols-[auto_minmax(0,1fr)_auto_10rem_auto]">
                  <Portrait name={user.name || user.email} />
                  <span className="min-w-0"><span className="block truncate font-semibold">{user.name || user.email}</span><span className="block truncate text-sm text-ink-soft">{user.email}</span></span>
                  <span className="flex flex-wrap gap-1.5 empty:hidden @max-2xl:order-last @max-2xl:col-span-2 @max-2xl:col-start-2"><Chips user={user} /></span>
                  <span className="hidden text-right text-sm text-ink-soft @2xl:block">{user.seen ? t('openedOn', { date: day(user.seen) }) : t('neverOpened')}</span>
                  <ChevronRight aria-hidden size={20} className="text-edge transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-4">
            <p role="status" className="text-sm text-ink-soft">{t('rangeOf', { from: formatCount(from + 1), to: formatCount(from + data.users.length), total: formatCount(data.total) })}</p>
            {data.total > PAGE && (
              <div className="flex gap-2">
                <button className="button quiet" disabled={from === 0} onClick={() => setAsked({ ...asked, page: asked.page - 1 })}><ChevronLeft aria-hidden size={18} />{t('previous')}</button>
                <button className="button quiet" disabled={from + PAGE >= data.total} onClick={() => setAsked({ ...asked, page: asked.page + 1 })}>{t('next')}<ChevronRight aria-hidden size={18} /></button>
              </div>
            )}
          </div>
        </div>
      )}
      {open && <UserSheet id={open} changed={reload} onClose={() => setOpen(undefined)} />}
    </>
  )
}

function Chips({ user }: { user: User }) {
  const { t } = useI18n()
  return (
    <>
      {user.suspended && <span className="chip late">{t('onlySuspended')}</span>}
      {user.pro === 'waiting' && <span className="chip late">{t('onlyWaiting')}</span>}
      {user.pro === 'on' && <span className="chip done">{t('pro')}</span>}
      {user.admin && <span className="chip">{t('admin')}</span>}
      {!user.confirmed && <span className="chip">{t('onlyUnconfirmed')}</span>}
    </>
  )
}

/** Who asked for Pro and has no answer yet, longest waiting first. */
export function Requests() {
  const { t, day } = useI18n()
  const { data, failed, reload } = useAdmin('admin_users', { find: '', state: 'waiting', page: 0 })
  const [open, setOpen] = useState<string>()
  if (!data) return <Waiting failed={failed} reload={reload} />
  return (
    <>
      {data.users.length === 0 ? <p className="text-ink-soft">{t('noRequests')}</p> : (
        <ul className="grid gap-4">
          {data.users.map((user) => (
            <li key={user.id} className="panel flex flex-wrap items-center gap-x-6 gap-y-4">
              <div className="min-w-0 grow basis-56">
                <button className="link block max-w-full truncate text-left" onClick={() => setOpen(user.id)}>{user.name || user.email}</button>
                <p className="truncate text-sm text-ink-soft">{user.email}</p>
                <p className="mt-1 text-sm text-ink-soft">{t('askedProOn', { date: day(user.requested_at!.slice(0, 10)) })}</p>
              </div>
              <AnswerPro user={user} changed={reload} />
            </li>
          ))}
        </ul>
      )}
      {data.total > data.users.length && <p className="text-sm text-ink-soft">{t('rangeOf', { from: 1, to: data.users.length, total: formatCount(data.total) })}</p>}
      {open && <UserSheet id={open} changed={reload} onClose={() => setOpen(undefined)} />}
    </>
  )
}

/** What an admin does to one account: in the database, or through the server where it is about signing in. */
function useAct(user: Pick<User, 'id'>, changed: () => Promise<void>) {
  const { t } = useI18n()
  const { refresh, notify } = useBook()
  return async (action: string, done: Key) => {
    if (['suspended', 'let_back', 'signed_out', 'deleted'].includes(action)) {
      const answer = await callServer('/api/admin', { method: 'POST', body: JSON.stringify({ action, about: user.id }) })
      if (!answer.ok) throw new Say('saveFailed')
    } else await sure(backend().rpc('admin_act', { action, about: user.id }))
    notify(t(done))
    await Promise.all([changed(), refresh()]) // the count in the menu comes with the book
  }
}

function AnswerPro({ user, changed }: { user: User; changed: () => Promise<void> }) {
  const { t } = useI18n()
  const act = useAct(user, changed)
  const give = useSubmit(() => act('pro_given', 'proGiven')), refuse = useSubmit(() => act('pro_refused', 'proRefusedDone'))
  const error = give.error ?? refuse.error
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-3">
        <form onSubmit={give.onSubmit}><button className="button" disabled={give.busy || refuse.busy}>{t('givePro')}</button></form>
        {user.pro === 'waiting' && <form onSubmit={refuse.onSubmit}><button className="button quiet" disabled={give.busy || refuse.busy}>{t('refusePro')}</button></form>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}

/** One account: what it is, how much it is used, and what can be done to it. `id` may also be its email. */
export function UserSheet({ id, changed, onClose }: { id: string; changed: () => Promise<void>; onClose: () => void }) {
  const { t, day } = useI18n()
  const { owner } = useBook()
  const { data, failed, reload } = useAdmin('admin_users', { find: id, state: 'all', page: 0 })
  const user = data?.users.find((one) => one.id === id || one.email === id)
  const act = useAct(user ?? { id }, async () => { await Promise.all([changed(), reload()]) })
  const part = (title: Key, children: ReactNode) => <section className="grid justify-items-start gap-3 border-t border-line pt-5"><h3 className="font-semibold">{t(title)}</h3>{children}</section>
  return (
    <Sheet title={user ? user.name || user.email : t('userColumn')} detail={user?.name ? user.email : undefined} onClose={onClose}>
      {!user ? data ? <p>{t('noUsers')}</p> : <Waiting failed={failed} reload={reload} /> : (
        <div className="grid gap-6">
          <div className="flex flex-wrap gap-1.5 empty:hidden"><Chips user={user} /></div>
          <Facts rows={[
            [t('personPhoneShort'), user.phone && `+${user.phone}`], [t('joined'), day(user.joined.slice(0, 10))], [t('lastOpened'), user.seen ? day(user.seen) : t('neverOpened')],
            [t('peopleInBooks'), formatCount(user.people)], [t('loansInBooks'), formatCount(user.loans)], [t('bankLoansInBooks'), formatCount(user.bank_loans)], [t('entriesInBooks'), formatCount(user.entries)],
            [t('filesInBooks'), t('filesWithSize', { count: formatCount(user.files), size: formatSize(user.bytes) })],
            [t('questionsMonth'), formatCount(user.questions_month)], [t('questionsAll'), formatCount(user.questions)],
          ]} />
          {part('pro', user.pro === 'on'
            ? <ConfirmDelete key="take" label={t('takePro')} ask={t('takeProAsk')} act={t('takePro')} onDelete={() => act('pro_taken', 'proTaken')} />
            : <>{user.pro && <p className="hint">{user.pro === 'waiting' ? t('askedProOn', { date: day(user.requested_at!.slice(0, 10)) }) : t('proWasRefused')}</p>}<AnswerPro user={user} changed={async () => { await Promise.all([changed(), reload()]) }} /></>)}
          {user.confirmed && user.id !== owner.id && part('admin', user.admin
            ? <><ConfirmDelete key="remove" label={t('removeAdmin')} ask={t('removeAdminAsk')} act={t('removeAdmin')} onDelete={() => act('admin_removed', 'adminRemoved')} /><p className="hint">{t('adminsProtected')}</p></>
            : <ConfirmDelete key="make" label={t('makeAdmin')} ask={t('makeAdminAsk')} act={t('makeAdmin')} onDelete={() => act('admin_added', 'adminMade')} />)}
          {!user.admin && part('security', (
            <>
              <ConfirmDelete label={t('signOutUser')} ask={t('signOutUserAsk')} act={t('signOutUser')} onDelete={() => act('signed_out', 'userSignedOut')} />
              {user.suspended
                ? <ConfirmDelete key="back" label={t('letBack')} ask={t('isBack')} act={t('letBack')} onDelete={() => act('let_back', 'isBack')} />
                : <ConfirmDelete key="suspend" label={t('suspend')} ask={t('suspendAsk')} act={t('suspend')} onDelete={() => act('suspended', 'suspended')} />}
              <DeleteUser email={user.email} erase={async () => { await act('deleted', 'userDeleted'); onClose() }} />
            </>
          ))}
        </div>
      )}
    </Sheet>
  )
}

function DeleteUser({ email, erase }: { email: string; erase: () => Promise<void> }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    if (text(form, 'email').toLowerCase() !== email) throw new Say('emailDiffers')
    await erase()
  })
  if (!open) return <button className="link min-h-8 text-sm text-owe" onClick={() => setOpen(true)}>{t('deleteUser')}</button>
  return (
    <form onSubmit={onSubmit} className="grid w-full gap-4 rounded-control bg-owe-tint p-4">
      <p className="font-medium">{t('deleteUserAsk')}</p>
      <label className="field">{t('email')}<input name="email" type="email" required autoComplete="off" autoFocus /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="button danger" disabled={busy}>{t('deleteUser')}</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}
