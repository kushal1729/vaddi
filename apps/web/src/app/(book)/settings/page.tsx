'use client'
import { Bell, ChevronRight, Database, FileUp, Landmark, Languages, LifeBuoy, LockKeyhole, LogOut, MessageCircleQuestionMark, Monitor, Moon, Sun, UserRound, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { callServer } from '@/components/ai-access'
import { AssistantSettings, ConnectionSettings } from '@/components/ai-settings'
import { AlertSettings, stopAlertsElsewhere } from '@/components/alert-settings'
import { AppLockSettings } from '@/components/app-lock'
import { useBook } from '@/components/book-provider'
import { DownloadRecords } from '@/components/download-records'
import { check } from '@/components/gate'
import { Help } from '@/components/help'
import { LenderSettings } from '@/components/lender-settings'
import { Choices, Facts, Heading } from '@/components/parts'
import { PhoneAlerts } from '@/components/phone'
import { PhotoButton } from '@/components/photo-button'
import { Sheet } from '@/components/sheet'
import { LeaveWaiting } from '@/components/shell'
import { useSignOut } from '@/components/sync-notice'
import { text, useSubmit } from '@/components/use-submit'
import { language, languages, Say, useI18n, type Key, type Lang } from '@/i18n'
import { backend, loadRaw } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { textSize, theme } from '@/lib/device-setting'
import { inApp } from '@/lib/native'
import { fullPhone } from '@/lib/place'
import { saveFile } from '@/lib/save-file'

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

/** Every section of the settings, in the order of the list. */
const sections = {
  profile: { label: 'personalInfo', about: 'personalInfoHint', icon: UserRound, show: Profile },
  business: { label: 'business', about: 'businessList', icon: Landmark, show: () => <Panel name="business" about="businessHint"><LenderSettings /></Panel> },
  alerts: { label: 'alertsTitle', about: 'alertsHint', icon: Bell, show: () => <Panel name="alertsTitle" about="alertsHint">{inApp ? <PhoneAlerts /> : <AlertSettings />}</Panel> },
  display: { label: 'languageAndDisplay', about: 'languageAndDisplayHint', icon: Languages, show: Display },
  assistant: {
    label: 'assistantAndApps', about: 'assistantAndAppsHint', icon: MessageCircleQuestionMark,
    show: () => <><Panel name="assistant" about="assistantHint"><AssistantSettings /></Panel><Panel name="connections" about="connectionsHint"><ConnectionSettings /></Panel></>,
  },
  security: { label: 'security', about: 'securityHint', icon: LockKeyhole, show: Security },
  data: { label: 'yourData', about: 'yourDataList', icon: Database, show: YourData },
  help: { label: 'help', about: 'helpHint', icon: LifeBuoy, show: () => <Panel name="help" about="helpHint"><Help /></Panel> },
} satisfies Record<string, { label: Key; about: Key; icon: LucideIcon; show: () => ReactNode }>
type Part = keyof typeof sections

/** A list of sections beside the open one. On a phone they are two steps. */
export default function Settings() {
  const { t } = useI18n()
  const out = useSignOut()
  const asked = useSearchParams().get('part')
  const part = asked && Object.hasOwn(sections, asked) ? (asked as Part) : undefined
  const open = part ?? 'profile'
  const Open = sections[open].show
  return (
    <div className="grid gap-8 @4xl:grid-cols-[18rem_1fr] @4xl:gap-10">
      <div className={`grid content-start gap-6 ${part ? '@max-4xl:hidden' : ''}`}>
        <Heading title={t('settings')} />
        <nav aria-label={t('settings')} className="panel grid py-2! sm:py-2!">
          {(Object.keys(sections) as Part[]).map((name) => {
            const { label, about, icon: Icon } = sections[name]
            return (
              <Link key={name} href={`/settings?part=${name}`} aria-current={name === open ? 'page' : undefined} className="group -mx-3 flex min-h-14 items-center gap-4 rounded-control px-3 py-2.5 transition-colors hover:bg-paper @4xl:aria-[current=page]:bg-paper">
                <Icon aria-hidden size={20} className="shrink-0 text-ink-soft" />
                <span className="min-w-0 grow leading-snug"><span className="block font-semibold">{t(label)}</span><span className="hint block @4xl:hidden">{t(about)}</span></span>
                <ChevronRight aria-hidden size={18} className="shrink-0 text-edge @4xl:hidden" />
              </Link>
            )
          })}
        </nav>
        <div className="grid justify-items-start gap-3">
          <button className="button quiet" disabled={out.busy} onClick={out.ask}><LogOut aria-hidden size={18} />{t('signOut')}</button>
          <LeaveWaiting out={out} />
          {out.error && <p role="alert" className="error">{out.error}</p>}
        </div>
      </div>
      <div className={`grid min-w-0 content-start gap-6 ${part ? '' : '@max-4xl:hidden'}`}>
        <div className="@4xl:hidden"><Heading back={{ href: '/settings', label: t('settings') }} title={t(sections[open].label)} /></div>
        <Open />
      </div>
    </div>
  )
}

function Panel({ name, about, children }: { name: Key; about: Key; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <section aria-labelledby={name} className="panel grid gap-5">
      <div>
        <h2 id={name} className={`panel-title ${Object.values(sections).some((section) => section.label === name) ? '@max-4xl/page:hidden' : ''}`}>{t(name)}</h2>
        <p className="hint mt-1">{t(about)}</p>
      </div>
      <div className="grid min-w-0 content-start gap-6">{children}</div>
    </section>
  )
}

function Profile() {
  const { t } = useI18n()
  const { owner, book, renamed, refresh, notify } = useBook()
  const saved = book.account.phone
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = text(form, 'name')
    const phone = text(form, 'phone') ? fullPhone(text(form, 'phone')) : null
    if (phone && !/^[1-9]\d{7,14}$/.test(phone)) throw new Say('phoneWrong')
    if (phone !== saved) {
      const phones = backend().from('sign_in_phones')
      await sure(!phone ? phones.delete().eq('owner_id', owner.id) : saved ? phones.update({ phone }).eq('owner_id', owner.id) : phones.insert({ phone }))
      await refresh()
    }
    if (name !== owner.name) {
      check((await backend().auth.updateUser({ name })).error)
      renamed(name)
    }
    notify(t('saved'))
  })
  return (
    <Panel name="personalInfo" about="personalInfoHint">
      <PhotoButton personId={null} name={owner.name} photo={book.ownPhoto} />
      <form onSubmit={onSubmit} className="grid gap-5">
        <label className="field">{t('yourName')}<input name="name" required pattern=".*\S.*" maxLength={100} autoComplete="name" defaultValue={owner.name} /></label>
        <label className="field">{t('phoneOptional')}
          <input key={saved} name="phone" type="tel" maxLength={25} autoComplete="tel" defaultValue={saved ? `+${saved}` : ''} aria-describedby="phone-use" />
          <span id="phone-use" className="hint">{t('phoneSignIn')}</span>
        </label>
        <div className="border-t border-line pt-5"><Facts rows={[[t('email'), owner.email]]} /><p className="hint mt-1">{t('emailFixed')}</p></div>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button justify-self-start" disabled={busy}>{t('saveChanges')}</button>
      </form>
    </Panel>
  )
}

function Display() {
  const { t, lang } = useI18n()
  return (
    <>
      <Panel name="language" about="languageHint">
        <Choices name="language" legend="language" hideLegend options={language.options} value={lang} onChange={language.set} show={(code: Lang) => <span lang={code} className="optical">{languages[code]}</span>} />
      </Panel>
      <Panel name="display" about="displayHint">
        <Choices name="theme" legend="theme" options={theme.options} value={theme.useValue()} onChange={theme.set} show={(option) => {
          const { label, icon: Icon } = themes[option]
          return <><Icon aria-hidden size={22} /><span className="optical">{t(label)}</span></>
        }} />
        <Choices name="size" legend="textSize" options={textSize.options} value={textSize.useValue()} onChange={textSize.set} show={(option) => (
          <><span aria-hidden className={`grid h-7 place-items-center leading-none font-semibold ${sizes[option].sample}`}>{t('sizeSample')}</span><span className="optical">{t(sizes[option].label)}</span></>
        )} />
      </Panel>
    </>
  )
}

function Security() {
  const { t } = useI18n()
  const { notify } = useBook()
  const [open, setOpen] = useState(false)
  const others = useSubmit(async () => {
    check((await backend().auth.revokeOtherSessions()).error)
    await stopAlertsElsewhere()
    notify(t('othersSignedOut'))
  })
  return (
    <>
      <Panel name="security" about="securityHint">
        <div className="flex flex-wrap gap-3">
          <button className="button quiet" onClick={() => setOpen(true)}>{t('changePassword')}</button>
          <form onSubmit={others.onSubmit}><button className="button quiet" disabled={others.busy}>{t('signOutOthers')}</button></form>
        </div>
        {others.error && <p role="alert" className="error">{others.error}</p>}
      </Panel>
      <AppLockSettings />
      {open && <ChangePassword onClose={() => setOpen(false)} />}
    </>
  )
}

function YourData() {
  const { t } = useI18n()
  const { owner, book } = useBook()
  const [open, setOpen] = useState(false)
  const all = useSubmit(async () => {
    const file = new Blob([JSON.stringify({ name: owner.name, email: owner.email, ...await loadRaw() }, null, 1)], { type: 'application/json' })
    await saveFile(file, `vaddi-${book.today}.json`)
  })
  return (
    <Panel name="yourData" about="yourDataHint">
      <div className="grid justify-items-start gap-3">
        <Link href="/import" className="button quiet"><FileUp aria-hidden size={18} />{t('bringIn')}</Link>
        <p className="hint">{t('bringInHint')}</p>
      </div>
      <div className="grid justify-items-start gap-3">
        <DownloadRecords items={book.history} />
        <p className="hint">{t('downloadHint')}</p>
      </div>
      <form onSubmit={all.onSubmit} className="grid justify-items-start gap-3">
        <button className="button quiet" disabled={all.busy}>{t('downloadAll')}</button>
        <p className="hint">{t('downloadAllHint')}</p>
        {all.error && <p role="alert" className="error">{all.error}</p>}
      </form>
      <div className="grid justify-items-start gap-3 border-t border-line pt-5">
        <button className="button quiet text-owe!" onClick={() => setOpen(true)}>{t('deleteAccount')}</button>
        <p className="hint">{t('deleteAccountHint')}</p>
      </div>
      {open && <DeleteAccount onClose={() => setOpen(false)} />}
    </Panel>
  )
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const { notify } = useBook()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    check((await backend().auth.changePassword({
      currentPassword: String(form.get('current')), newPassword: String(form.get('new')), revokeOtherSessions: form.has('others'),
    })).error)
    if (form.has('others')) await stopAlertsElsewhere()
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

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const { book, signOut } = useBook()
  const loans = [...book.lent, ...book.bank]
  const count = (of: 'lines' | 'documents') => loans.reduce((sum, loan) => sum + loan[of].length, 0)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const answer = await callServer('/api/delete-account', { method: 'POST', body: JSON.stringify({ password: form.get('password') }) })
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
