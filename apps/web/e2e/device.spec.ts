import { expect, test, type Page } from '@playwright/test'
import { account, backendUrl, cleanUp, fitsTheScreen, go, lendAndCollect, settings, sheet, signIn, withoutApp } from './helpers'

test.afterAll(cleanUp)

/** What the browser refused because of the site's own rules. */
function refusals(page: Page) {
  const found: string[] = []
  page.on('console', (message) => { if (/Content Security Policy|Permissions-Policy|Permissions policy|Cross-Origin-Opener/i.test(message.text())) found.push(message.text()) })
  return found
}

test('the book opens without a connection, and what is written there is sent once', async ({ page, context }, info) => {
  test.setTimeout(180_000)
  const email = account('offline')
  await signIn(page, email)
  await lendAndCollect(page, 'Lakshmi')
  await page.evaluate(() => localStorage.setItem('vaddi.sw', 'on')) // the website does this by itself
  await page.reload()
  // The development server reloads the page when somebody edits a file.
  await expect.poll(() => page.evaluate(async () => Boolean(await caches.match('/import'))).catch(() => false), { timeout: 120_000 }).toBe(true)
  await page.reload() // the development server loads one more file late, which is kept once it is used
  await expect(page.getByText('Lakshmi').filter({ visible: true }).first()).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('You are offline. This is your book as it was on')).toBeVisible()
  await expect(page.getByText('Lakshmi').filter({ visible: true }).first()).toBeVisible()
  await page.goto('/lent')
  await page.getByRole('link', { name: /Lakshmi/ }).first().click()
  await page.getByRole('button', { name: 'Record a payment' }).click()
  await page.getByLabel('Amount received').fill('512')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Saved on this device.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('offline.png') })

  await context.setOffline(false)
  const { db } = await withoutApp(email)
  const sent = async () => (await db.from('ledger_entries').select('id').eq('amount_paise', 512_00)).data?.length
  await expect.poll(sent, { timeout: 45_000 }).toBe(1)
  await page.reload()
  await expect(page.getByText('You are offline.')).toBeHidden()
  await expect(page.getByText('₹512').first()).toBeVisible()
  expect(await sent()).toBe(1)
})

test('the security rules of the site stop nothing that the app does, and what comes from elsewhere', async ({ page }) => {
  const stopped = refusals(page)
  await signIn(page, account('rules'))
  await lendAndCollect(page, 'Ravi')
  await page.getByLabel('Add photo or PDF').setInputFiles('public/icons/192.png')
  await page.getByRole('button', { name: 'View' }).click()
  await expect.poll(() => sheet(page).getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await page.evaluate(async () => (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((track) => track.stop()))
  expect(stopped).toEqual([])
  await page.evaluate(() => fetch('https://example.com').catch(() => {}))
  expect(stopped.length).toBeGreaterThan(0)
})

test('the phone apps may call the server and the backend, and no other site may', async ({ request }) => {
  for (const origin of ['https://localhost', 'capacitor://localhost', 'https://example.com']) {
    for (const address of ['/api/phone-sign-in', `${backendUrl}/auth/sign-in/email`, `${backendUrl}/rest/loans`]) {
      const answer = await request.fetch(address, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } })
      expect(answer.headers()['access-control-allow-origin'], `${address} from ${origin}`).toBe(origin === 'https://example.com' ? undefined : origin)
    }
  }
})

const enter = async (page: Page, pin: string) => {
  await page.getByLabel('Enter your PIN').fill(pin)
  await page.getByRole('button', { name: 'Open my book' }).click()
}
/** The app goes to the background, or comes back. */
const away = (page: Page, hidden: boolean) => page.evaluate((hidden) => {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}, hidden)

test('a PIN keeps the book closed on this device', async ({ page }, info) => {
  await page.clock.install()
  await signIn(page, account('pin'))
  await lendAndCollect(page, 'Lakshmi')
  await settings(page, 'security')
  await page.getByRole('button', { name: 'Set a PIN' }).click()
  await sheet(page).getByLabel('New PIN').fill('4826')
  await sheet(page).getByLabel('The same PIN again').fill('4827')
  await sheet(page).getByRole('button', { name: 'Set a PIN' }).click()
  await expect(sheet(page).getByRole('alert')).toHaveText('The two PINs are not the same.')
  await page.screenshot({ path: info.outputPath('set.png') })
  await sheet(page).getByLabel('The same PIN again').fill('4826')
  await sheet(page).getByRole('button', { name: 'Set a PIN' }).click()
  await expect(page.getByText('Your PIN is set.')).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true })
  expect(await page.evaluate(() => localStorage.getItem('vaddi.lock'))).not.toContain('4826')

  // Opening the app again asks for it, and nothing of the book is in the page.
  await go(page, '/')
  await expect(page.getByText('Lakshmi').filter({ visible: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Enter your PIN')).toBeFocused()
  await page.waitForTimeout(500) // the book has loaded by now
  expect(await page.content()).not.toContain('Lakshmi')
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('locked.png') })
  await enter(page, '1111')
  await expect(page.getByRole('alert').filter({ hasText: 'PIN' })).toHaveText('That is not the PIN. Try again.')
  await enter(page, '4826')
  await expect(page.getByText('Lakshmi').filter({ visible: true }).first()).toBeVisible()

  // A short look at another app is fine; a longer one is not.
  await away(page, true)
  await page.clock.fastForward(60_000)
  await away(page, false)
  await expect(page.getByLabel('Enter your PIN')).toBeHidden()
  await away(page, true)
  await page.clock.fastForward(121_000)
  await expect(page.getByLabel('Enter your PIN')).toBeVisible()
  await away(page, false)

  for (let i = 0; i < 4; i++) {
    await enter(page, '0000')
    await expect(page.getByText('That is not the PIN. Try again.')).toBeVisible()
    await expect(page.getByLabel('Enter your PIN')).toHaveValue('')
  }
  await enter(page, '0000')
  await expect(page.getByText('Wait 30 seconds')).toBeVisible()
  await enter(page, '4826')
  await expect(page.getByText(/Wait \d+ seconds/)).toBeVisible() // the right one has to wait too
  await page.getByRole('button', { name: 'Forgot PIN' }).click()
  await expect(page.getByText('Sign out, then sign in again')).toBeVisible()
  await page.screenshot({ path: info.outputPath('forgot.png'), fullPage: true })
  await page.clock.fastForward(31_000)
  await enter(page, '4826')
  await expect(page.getByText('Lakshmi').filter({ visible: true }).first()).toBeVisible()

  // Forgotten: signing out is the way back, and it leaves nothing here.
  await page.reload()
  await page.getByRole('button', { name: 'Forgot PIN' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByLabel('Password')).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('vaddi.lock'))).toBeNull()
})

test('the lock in Telugu, in the dark, at the largest text size', async ({ page }, info) => {
  await signIn(page, account('pin-te'))
  await page.evaluate(() => { for (const [name, value] of [['size', 'larger'], ['theme', 'dark'], ['language', 'te']]) localStorage.setItem(`vaddi.${name}`, value!) })
  await page.goto('/settings?part=security')
  await page.getByRole('button', { name: 'PIN పెట్టండి' }).click()
  await page.getByLabel('కొత్త PIN').fill('123456')
  await page.getByLabel('అదే PIN మళ్ళీ').fill('123456')
  await sheet(page).getByRole('button', { name: 'PIN పెట్టండి' }).click()
  await expect(sheet(page)).toBeHidden()
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('settings-te.png'), fullPage: true })
  await page.reload()
  await expect(page.getByLabel('మీ PIN ఇవ్వండి')).toBeVisible()
  await page.getByRole('button', { name: 'PIN మర్చిపోయారా' }).click()
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('locked-te.png'), fullPage: true })
})
