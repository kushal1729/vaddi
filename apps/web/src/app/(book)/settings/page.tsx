'use client'
import { LogOut, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useBook } from '@/components/book-provider'
import { DownloadRecords } from '@/components/download-records'
import { check } from '@/components/gate'
import { Heading } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { language, languages, Say, useI18n, type Key, type Lang } from '@/i18n'
import { backend } from '@/lib/backend'
import { textSize, theme } from '@/lib/device-setting'

const themes: Record<(typeof theme.options)[number], { label: Key; icon: LucideIcon }> = {
  system: { label: 'themeSystem', icon: Monitor },
  light: { label: 'themeLight', icon: Sun },
  dark: { label: 'themeDark', icon: Moon },
}
const sizes: Record<(typeof textSize.options)[number], { label: Key; sample: string }> = {
  standard: { label: 'sizeStandard', sample: 'text-[16px]' },
  large: { label: 'sizeLarge', sample: 'text-[20px]' },
  larger: { label: 'sizeLarger', sample: 'text-[25px]' },
}

export default function Settings() {
  const { t, lang } = useI18n()
  const { signOut, notify, book } = useBook()
  const [user, setUser] = useState<{ name?: string; email?: string }>()
  const [open, setOpen] = useState<'password' | 'delete'>()
  useEffect(() => { void backend().auth.getSession().then(({ data }) => setUser(data.session?.user)) }, [])
  const chosenTheme = theme.useValue()
  const chosenSize = textSize.useValue()
  const profile = useSubmit(async (form) => {
    check((await backend().auth.updateUser({ name: text(form, 'name') })).error)
    notify(t('saved'))
  })
  const others = useSubmit(async () => {
    check((await backend().auth.revokeOtherSessions()).error)
    notify(t('othersSignedOut'))
  })
  return (
    <div className="grid max-w-4xl gap-6">
      <Heading title={t('settings')}>
        <button className="button quiet" onClick={() => signOut()}><LogOut aria-hidden size={18} />{t('signOut')}</button>
      </Heading>

      <Section name="personalInfo" about="personalInfoHint">
        {user && (
          <form onSubmit={profile.onSubmit} className="grid gap-5">
            <label className="field">{t('yourName')}<input name="name" required pattern=".*\S.*" maxLength={100} autoComplete="name" defaultValue={user.name} /></label>
            <label className="field">{t('email')}<input value={user.email} readOnly aria-describedby="email-fixed" className="bg-paper! text-ink-soft!" /><span id="email-fixed" className="hint">{t('emailFixed')}</span></label>
            {profile.error && <p role="alert" className="error">{profile.error}</p>}
            <button className="button justify-self-start" disabled={profile.busy}>{t('saveChanges')}</button>
          </form>
        )}
      </Section>

      <Section name="language" about="languageHint">
        <Choices name="language" legend="language" hideLegend options={language.options} value={lang} onChange={language.set} show={(code: Lang) => <span lang={code} className="optical">{languages[code]}</span>} />
      </Section>

      <Section name="display" about="displayHint">
        <Choices name="theme" legend="theme" options={theme.options} value={chosenTheme} onChange={theme.set} show={(option) => {
          const { label, icon: Icon } = themes[option]
          return <><Icon aria-hidden size={22} /><span className="optical">{t(label)}</span></>
        }} />
        <Choices name="size" legend="textSize" options={textSize.options} value={chosenSize} onChange={textSize.set} show={(option) => (
          <><span aria-hidden className={`grid h-7 place-items-center leading-none font-semibold ${sizes[option].sample}`}>{t('sizeSample')}</span><span className="optical">{t(sizes[option].label)}</span></>
        )} />
      </Section>

      <Section name="security" about="securityHint">
        <div className="flex flex-wrap gap-3">
          <button className="button quiet" onClick={() => setOpen('password')}>{t('changePassword')}</button>
          <form onSubmit={others.onSubmit}><button className="button quiet" disabled={others.busy}>{t('signOutOthers')}</button></form>
        </div>
        {others.error && <p role="alert" className="error">{others.error}</p>}
      </Section>

      <Section name="yourData" about="yourDataHint">
        <div className="grid justify-items-start gap-3">
          <DownloadRecords items={book.history} />
          <p className="hint">{t('downloadHint')}</p>
        </div>
        <div className="grid justify-items-start gap-3 border-t border-line pt-5">
          <button className="button quiet text-owe!" onClick={() => setOpen('delete')}>{t('deleteAccount')}</button>
          <p className="hint">{t('deleteAccountHint')}</p>
        </div>
      </Section>

      {open === 'password' && <ChangePassword onClose={() => setOpen(undefined)} />}
      {open === 'delete' && user?.email && <DeleteAccount email={user.email} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

function Section({ name, about, children }: { name: Key; about: Key; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <section aria-labelledby={name} className="panel grid gap-x-10 gap-y-5 @2xl:grid-cols-[15rem_1fr]">
      <div>
        <h2 id={name} className="panel-title">{t(name)}</h2>
        <p className="hint mt-1">{t(about)}</p>
      </div>
      <div className="grid min-w-0 content-start gap-6">{children}</div>
    </section>
  )
}

/** One choice out of a few, all visible. It applies at once. */
function Choices<T extends string>({ name, legend, hideLegend, options, value, onChange, show }: { name: string; legend: Key; hideLegend?: boolean; options: readonly T[]; value: T; onChange: (value: T) => void; show: (option: T) => ReactNode }) {
  const { t } = useI18n()
  return (
    <fieldset className="min-w-0">
      <legend className={hideLegend ? 'sr-only' : 'mb-2 font-medium'}>{t(legend)}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] gap-3">
        {options.map((option) => (
          <label key={option} className="choice">
            <input type="radio" name={name} value={option} checked={option === value} onChange={() => onChange(option)} className="sr-only" />
            {show(option)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const { notify } = useBook()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    check((await backend().auth.changePassword({
      currentPassword: String(form.get('current')), newPassword: String(form.get('new')), revokeOtherSessions: form.has('others'),
    })).error)
    onClose()
    notify(t('passwordChanged'))
  })
  return (
    <Sheet title={t('changePassword')} onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-5">
        <label className="field">{t('currentPassword')}<input name="current" type="password" required autoComplete="current-password" /></label>
        <label className="field">{t('newPassword')}
          <input name="new" type="password" required minLength={8} maxLength={128} autoComplete="new-password" aria-describedby="new-hint" />
          <span id="new-hint" className="hint">{t('passwordHint')}</span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium"><input name="others" type="checkbox" defaultChecked className="size-5 accent-ink" /><span className="optical">{t('signOutOthersToo')}</span></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large" disabled={busy}>{t('changePassword')}</button>
      </form>
    </Sheet>
  )
}

function DeleteAccount({ email, onClose }: { email: string; onClose: () => void }) {
  const { t } = useI18n()
  const { book, signOut } = useBook()
  const loans = [...book.lent, ...book.bank]
  const count = (of: 'lines' | 'documents') => loans.reduce((sum, loan) => sum + loan[of].length, 0)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const answer = await fetch('/api/delete-account', { method: 'POST', body: JSON.stringify({ email, password: form.get('password') }) })
      .catch(() => { throw new Say('offline') })
    const { code } = await answer.json().catch(() => ({}))
    if (code === 'INVALID_EMAIL_OR_PASSWORD') throw new Say('wrongPassword')
    if (answer.status === 429) throw new Say('tooManyTries')
    if (!answer.ok) throw new Say('deleteFailed')
    await signOut('accountDeleted')
  })
  return (
    <Sheet title={t('deleteAccount')} onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-5">
        <p className="rounded-control bg-owe-tint p-4 leading-relaxed font-medium">{t('deleteAccountText', { loans: loans.length, payments: count('lines'), proofs: count('documents') })}</p>
        <div className="grid justify-items-start gap-3"><DownloadRecords items={book.history} /><p className="hint">{t('downloadHint')}</p></div>
        <label className="field">{t('passwordToConfirm')}<input name="password" type="password" required autoComplete="current-password" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large danger" disabled={busy}>{t('deleteAccount')}</button>
      </form>
    </Sheet>
  )
}
