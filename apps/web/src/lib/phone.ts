/** What only the phone app can do. The website never loads this file. */
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth'
import { App } from '@capacitor/app'
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { AgeRange, type AgeRangeResult } from '@capgo/capacitor-age-range'
import { Printer } from '@capgo/capacitor-printer'
import type { Reminder } from './reminders'

export const android = Capacitor.getPlatform() === 'android'
const ADULTS = '/adults.html' // src/app/(phone)/adults
const SHARED = 'shared'

/** Runs once for every page the app loads, before the page does anything itself. */
export function start() {
  if (location.pathname === ADULTS) void SplashScreen.hide()
  else void askAge().then((child) => (child ? location.replace(ADULTS) : SplashScreen.hide()))
  void App.addListener('backButton', ({ canGoBack }) => {
    const sheet = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
    if (sheet) sheet.close()
    else if (canGoBack && !document.querySelector('[data-cover]')) history.back()
    else void App.minimizeApp()
  })
  // Comes only once the app claims links to the website: see docs/mobile.md.
  void App.addListener('appUrlOpen', ({ url }) => {
    const { pathname, search } = new URL(url)
    location.assign(`${location.protocol}//${location.host}${pathname}${search}`)
  })
  document.addEventListener('click', onClick, true)
  window.print = () => {
    window.dispatchEvent(new Event('beforeprint'))
    void Printer.printWebView({ name: document.title }).catch(console.error).finally(() => window.dispatchEvent(new Event('afterprint')))
  }
  if (android) navigator.share = async ({ title, text, url } = {}) => {
    await Share.share({ title, text, url }).catch(() => { throw new DOMException('Not shared', 'AbortError') })
  }
  matchBars()
  // Copies made for sharing, and pictures the camera left behind, have served their purpose. Mostly there are none.
  for (const [directory, path] of [[Directory.Cache, SHARED], [Directory.External, 'Pictures']] as const) {
    void Filesystem.rmdir({ directory, path, recursive: true }).catch(() => {})
  }
}

/** Our own pages open here instead of in a browser, and files made in the app go to the phone. The system opens every other link. */
function onClick(event: MouseEvent) {
  const link = event.target instanceof Element && event.target.closest('a')
  if (!link) return
  if (link.protocol === 'blob:') {
    event.preventDefault()
    void fetch(link.href).then((file) => file.blob()).then((file) => shareFile(file, link.download || `vaddi.${file.type.split('/')[1]}`)).catch(console.error)
  } else if (link.protocol === location.protocol && link.host === location.host) link.removeAttribute('target')
}

/** Hands a file to the phone, which asks where it should go: another app, a folder, a printer. */
export async function shareFile(file: Blob, name: string) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1]!)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  const { uri } = await Filesystem.writeFile({ directory: Directory.Cache, path: `${SHARED}/${name.replace(/[\\/:*?"<>|#%]/g, '-')}`, data, recursive: true })
  await Share.share({ files: [uri] }).catch(console.info) // closing the phone's list without choosing is no mistake
}

/** The clock and the battery stay readable on whatever the page shows behind them. */
function matchBars() {
  // An older WebView ends below the clock. What is there follows the phone's own theme, and the icons already do too.
  if (android && Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1]) < 140) return
  const { Dark, Light, Default } = SystemBarsStyle
  let shown = ''
  const look = () => {
    const saved = document.documentElement.dataset.theme
    const theme = saved === 'dark' ? Dark : saved === 'light' ? Light : Default
    const locked = document.querySelector('[data-cover]')
    const top = locked || (!document.getElementById('page') && document.querySelector('.vault')) ? Dark : theme // the same rule as in apps/mobile/pages.mjs
    const bottom = locked ? Dark : theme
    if (shown === top + bottom) return
    shown = top + bottom
    void SystemBars.setStyle({ style: top, bar: SystemBarType.StatusBar })
    if (android) void SystemBars.setStyle({ style: bottom, bar: SystemBarType.NavigationBar })
  }
  look()
  new MutationObserver(look).observe(document.documentElement, { childList: true, subtree: true, attributeFilter: ['data-theme'] })
}

/** Asks the phone to check the fingerprint or face of its owner. */
export const isOwner = (why: string, cancelTitle: string) =>
  BiometricAuth.authenticate({ cancelTitle, ...(android ? { androidTitle: why } : { reason: why, iosFallbackTitle: '' }) }).then(() => true, () => false)

/** What the store's answer means. Anything unclear lets the person in: the terms already ask everyone to be 18. */
export const isChild = ({ status, ageLower = 0, ageUpper = 99 }: Pick<AgeRangeResult, 'status' | 'ageLower' | 'ageUpper'>) => status === 'SHARING' && ageLower < 18 && ageUpper <= 18

const ASKED = 'vaddi.age-asked'
const AgeLaw = registerPlugin<{ applies: () => Promise<{ value: boolean }> }>('AgeLaw') // ios/App/App/AgeLaw.swift
/**
 * Some laws make every app ask the store how old the person is, after installing it and after an update. The answer is used here
 * and nowhere else. Only "asked for this version" is kept, and only when the person may come in, so a child is stopped every time.
 */
async function askAge() {
  if (localStorage.getItem(ASKED) === process.env.APP_VERSION) return false
  try {
    if (!android && !(await AgeLaw.applies()).value) return false // Apple's question is for the places with such a law
    const answer = await AgeRange.requestAgeRange({ ageGates: [18], androidAgeSignalsAccess: 'whenMandatory' })
    if (isChild(answer)) return true
    if (answer.status === 'SHARING' || answer.status === 'DECLINED_SHARING') localStorage.setItem(ASKED, process.env.APP_VERSION!)
  } catch (e) {
    console.info(e) // no store or no connection: asked again the next time
  }
  return false
}

export const mayRemind = async () => (await LocalNotifications.checkPermissions()).display === 'granted'
export const askToRemind = async () => (await LocalNotifications.requestPermissions()).display === 'granted'
export const onReminder = (open: (url: string) => void) => LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => open(notification.extra.url))

let planned: string | undefined, turn = Promise.resolve()
/** Replaces everything this phone has planned to say. One plan after the other, so that two changes of the book never mix. */
export const plan = (reminders: Reminder[]) => (turn = turn.then(async () => {
  const next = JSON.stringify(reminders)
  if (next === planned) return
  await LocalNotifications.cancelAll()
  planned = undefined
  const notifications = reminders.map(({ on, title, body, url }, i) => ({ id: i + 1, title, body, extra: { url }, schedule: { at: new Date(`${on}T09:00:00`), allowWhileIdle: true }, isExactNotification: false }))
    .filter(({ schedule }) => schedule.at.getTime() > Date.now())
  if (notifications.length) {
    if (!await mayRemind()) return // taken back in the phone's settings; the next change of the book tries again
    await LocalNotifications.schedule({ notifications })
  }
  planned = next
}).catch(console.error))
