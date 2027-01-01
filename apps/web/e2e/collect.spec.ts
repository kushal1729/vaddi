import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { account, cleanUp, fitsTheScreen, language, monthsAgo, query, settings, sheet, signIn } from './helpers'

test.afterAll(cleanUp)

const hourIn = (timeZone: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format())
const dayIn = (timeZone: string, days = 0) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(Date.now() + days * 86_400_000)
const zones = ['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland', 'Europe/London']
/** Somewhere it is the middle of the day now, so that the time of the test run does not matter. */
const awake = zones.find((zone) => hourIn(zone) >= 9 && hourIn(zone) < 18)!
const asleep = zones.find((zone) => hourIn(zone) < 7 || hourIn(zone) >= 20)!
const shown = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** A lender with two borrowers of one name, both late, one of whom broke a promise. */
async function lender(page: Page) {
  const email = account('collector')
  await signIn(page, email)
  const id = JSON.parse(query(`select id from auth."user" where email = '${email}'`))[0].id as string
  const lend = (name: string, more: string, months: number) => query(`with b as (insert into public.borrowers (owner_id, name, phone, language) values ('${id}', '${name}', ${more}) returning id) insert into public.loans (owner_id, borrower_id, principal_paise, annual_bps, start_date) select '${id}', id, 10000000, 2400, '${monthsAgo(months)}' from b`)
  const move = (zone: string) => query(`insert into public.lender_profiles (owner_id, country, time_zone, business) values ('${id}', 'IN', '${zone}', 'Sri Finance') on conflict (owner_id) do update set time_zone = excluded.time_zone, business = excluded.business`)
  move(awake)
  lend('ravi', `'98765 43210', 'te'`, 2)
  lend('ravi', `null, null`, 4)
  query(`insert into public.follow_ups (owner_id, loan_id, kind, promised_on, created_at) select '${id}', id, 'promise', '${dayIn(awake, -3)}', now() - interval '10 days' from public.loans where owner_id = '${id}' and start_date = '${monthsAgo(4)}'`)
  return { id, move }
}
const rows = (page: Page) => page.locator('#page li')
/** Opens the page with what was just written straight into the database, not with the copy this browser kept. */
async function open(page: Page) {
  await page.evaluate(() => new Promise((done) => { const gone = indexedDB.deleteDatabase('vaddi'); gone.onsuccess = gone.onerror = done }))
  await page.goto('/collect')
  await expect(rows(page)).toHaveCount(2)
}
const looker = (page: Page, info: TestInfo) => (name: string, fullPage = false) => page.screenshot({ path: info.outputPath(name), fullPage, animations: 'disabled' })

test('ask for money, note what was promised, and send a receipt', async ({ page, context }, info) => {
  const look = looker(page, info)
  const { move } = await lender(page)
  const opened: string[] = []
  await context.route('https://wa.me/**', (route) => { opened.push(route.request().url()); return route.fulfill({ body: '' }) }) // nothing leaves this computer
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)

  // One name, two people, two rows. Whoever is later and broke a promise comes first.
  const [first, second] = [rows(page).nth(0), rows(page).nth(1)]
  await expect(first).toContainText(/Ravi Loan 2.*₹8,000.*days late, promised .* and did not pay.*Last contact: promise to pay, 10 days ago/)
  await expect(second).toContainText(/Ravi Loan 1.*₹4,000.*days late.*No contact noted yet/)
  await expect(first).toContainText(`promised ${shown(dayIn(awake, -3))} and did not pay`)
  await expect(first.getByRole('link', { name: 'Call Ravi' })).toHaveCount(0) // no number to call
  await expect(second.getByRole('link', { name: 'Call Ravi' })).toHaveAttribute('href', 'tel:+919876543210')
  await expect(page.locator('label', { hasText: 'Late now' })).toContainText('₹12,000')
  await fitsTheScreen(page)
  await look('collect.png', true)

  // A reminder in the borrower's own language, sent through WhatsApp.
  await second.getByRole('button', { name: 'Remind Ravi' }).click()
  const message = sheet(page).getByLabel('Message')
  await expect(message).toHaveValue(/^నమస్తే Ravi గారు\. మీ ₹1,00,000 అప్పు \(నం\. 1\) మీద ₹4,000 వడ్డీ .*Sri Finance$/s)
  await message.fill(`${await message.inputValue()} 🙏 & more`)
  await look('remind.png')
  await expect(sheet(page).getByRole('link', { name: 'SMS' })).toHaveAttribute('href', /^sms:\+919876543210\?&body=/)
  const [chat] = await Promise.all([page.waitForEvent('popup'), sheet(page).getByRole('link', { name: 'WhatsApp' }).click()])
  await expect(sheet(page)).toBeHidden()
  await chat.close()
  const url = new URL(opened[0]!)
  expect(url.pathname).toBe('/919876543210')
  expect(url.searchParams.get('text')).toMatch(/^నమస్తే Ravi గారు\..*Sri Finance 🙏 & more$/s)
  await expect(page.getByText('Reminder to Ravi noted')).toBeVisible()
  await expect(second).toContainText('Last contact: reminder, today')

  // A second one on the same day, and one at night, are asked about first.
  move(asleep)
  await open(page)
  await rows(page).filter({ hasText: 'Loan 1' }).getByRole('button', { name: 'Remind Ravi' }).click()
  await expect(sheet(page).getByText('This is not a good hour to ask.')).toBeVisible()
  await expect(sheet(page).getByLabel('Message')).toHaveCount(0)
  await look('not-now.png')
  await page.keyboard.press('Escape')
  move(awake)
  await open(page)
  await second.getByRole('button', { name: 'Remind Ravi' }).click()
  await expect(sheet(page).getByText('You have already reminded Ravi about this loan today.')).toBeVisible()
  await expect(sheet(page).getByText('This is not a good hour to ask.')).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Continue anyway' }).click()
  await expect(sheet(page).getByRole('link', { name: 'WhatsApp' })).toBeFocused()
  await sheet(page).getByRole('button', { name: 'Copy' }).click()
  await expect(page.getByText('Message copied, and the reminder is noted')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^నమస్తే Ravi గారు/)

  // A promise with a date. Whoever named a day waits below those who did not.
  const friday = dayIn(awake, 2)
  await first.getByRole('button', { name: 'Note a call, visit or promise for Ravi' }).click()
  await sheet(page).locator('label', { hasText: 'They promised to pay' }).click()
  await sheet(page).getByLabel('They will pay on').fill(friday)
  await sheet(page).getByLabel('Note (optional)').fill('After the harvest')
  await look('promise.png')
  await sheet(page).getByRole('button', { name: 'Save note' }).click()
  await expect(sheet(page)).toBeHidden()
  await expect(second).toContainText(`promised to pay on ${shown(friday)}`)
  await page.locator('label', { hasText: 'Promised this week' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('Loan 2')

  // Noted by mistake: it can be taken back.
  await first.getByRole('button', { name: /^Note/ }).click()
  await expect(sheet(page).getByText('After the harvest')).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Delete' }).first().click()
  await sheet(page).getByRole('button', { name: 'Delete' }).first().click()
  await expect(sheet(page).getByText('After the harvest')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByText('Nobody is in this list.')).toBeVisible()
  await page.locator('label', { hasText: 'Late now' }).click()

  // Paid in full. The row goes, and the receipt stays open to be sent.
  await rows(page).filter({ hasText: 'Loan 1' }).getByRole('button', { name: 'Record a payment for Ravi' }).click()
  await sheet(page).getByRole('button', { name: 'Save and send receipt' }).click()
  await expect(sheet(page).getByRole('heading', { name: 'Receipt' })).toBeVisible()
  await expect(message).toHaveValue(/^రసీదు\nRavi గారు .* ఇచ్చిన ₹4,000 అందింది\..*₹4,000 వడ్డీ.*మిగిలిన అసలు: ₹1,00,000\..*Sri Finance$/s)
  await look('receipt.png')
  await sheet(page).getByRole('button', { name: 'Copy' }).click()
  await expect(sheet(page)).toBeHidden()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^రసీదు/)
  await expect(rows(page).filter({ hasText: 'Loan 1' })).toHaveCount(0)
})

test('the bell counts what is new and leads to it', async ({ page }, info) => {
  const look = looker(page, info)
  const { id } = await lender(page)
  query(`insert into public.bank_loans (owner_id, bank_name, kind, repayment, principal_paise, annual_bps, start_date, first_due_on, ends_on) values ('${id}', 'City Gold Loans', 'gold', 'interest', 5000000, 1050, '${monthsAgo(3)}', '${dayIn(awake, 2)}', '${dayIn(awake, 40)}')`)
  await page.reload()
  const bell = page.getByRole('button', { name: /^Alerts/ })
  await expect(bell).toHaveAccessibleName('Alerts, 5 new')
  await bell.click()
  const alerts = sheet(page).getByRole('listitem')
  await expect(alerts).toHaveCount(5)
  await expect(alerts.getByText('New', { exact: true })).toHaveCount(5)
  await expect(alerts.filter({ hasText: 'and did not pay' })).toHaveCount(1)
  await expect(alerts.filter({ hasText: 'City Gold Loans' })).toHaveCount(2) // the interest, and the renewal
  await look('bell.png')
  await page.keyboard.press('Escape')
  await expect(bell).toHaveAccessibleName('Alerts')
  await page.reload()
  await expect(bell).toHaveAccessibleName('Alerts') // remembered on this device
  await bell.click()
  await expect(alerts.getByText('New', { exact: true })).toHaveCount(0)
  await alerts.getByRole('link', { name: 'City Gold Loans' }).first().click()
  await expect(sheet(page)).toBeHidden()
  await expect(page.getByRole('heading', { name: 'City Gold Loans' })).toBeVisible()
  await settings(page, 'alerts')
  await expect(page.getByText('Alerts are not set up on this server yet.').or(page.getByText('Once a day, from 8 in the morning'))).toBeVisible()
})

test('alerts are turned on in this browser, follow its language, and are turned off', async ({ page }, info) => {
  const look = looker(page, info)
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`
  // A stand-in for the browser's push service, which a test must not call. The first time, the lender says no.
  await page.addInitScript((endpoint) => {
    Object.assign(window, { process: { env: { PUSH_PUBLIC_KEY: 'our key' } } })
    let here: object | null = null, asked = 0
    const pushManager = {
      getSubscription: async () => here,
      subscribe: async () => (here = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: 'their key', auth: 'their secret' } }), unsubscribe: async () => { here = null } }),
    }
    const registration = { pushManager }
    Object.defineProperty(navigator, 'serviceWorker', { value: { register: async () => registration, getRegistration: async () => registration, ready: Promise.resolve(registration), addEventListener() {} } })
    Notification.requestPermission = async () => (asked++ ? 'granted' : 'denied')
  }, endpoint)
  await signIn(page, account('alerted'))
  const saved = () => JSON.parse(query(`select language from public.push_subscriptions where endpoint = '${endpoint}'`))
  await settings(page, 'alerts')
  const turnOn = page.getByRole('button', { name: 'Turn on alerts in this browser' })
  await turnOn.click()
  await expect(page.getByText('Your browser did not allow alerts.')).toBeVisible()
  await look('alerts-refused.png')
  expect(saved()).toEqual([])
  await turnOn.click()
  await expect(page.getByRole('listitem').filter({ hasText: 'This browser' })).toContainText('Chrome')
  await expect(turnOn).toHaveCount(0)
  expect(saved()).toEqual([{ language: 'en' }])
  await look('alerts-on.png')
  await language(page, 'te')
  await expect.poll(saved).toEqual([{ language: 'te' }])
  await settings(page, 'alerts')
  await page.locator('#page li form button').click()
  await expect(page.getByRole('button', { name: 'ఈ బ్రౌజర్‌లో అలర్ట్‌లు ఆన్ చేయండి' })).toBeVisible()
  expect(saved()).toEqual([])
})

test('collections in Telugu, at the largest text size, in the dark', async ({ page }, info) => {
  const look = looker(page, info)
  await lender(page)
  await language(page, 'te')
  await page.evaluate(() => { localStorage.setItem('vaddi.size', 'larger'); localStorage.setItem('vaddi.theme', 'dark') })
  await open(page)
  await fitsTheScreen(page)
  await look('collect-te.png', true)
  await rows(page).nth(1).getByRole('button').first().click()
  await expect(sheet(page).locator('textarea')).toBeVisible()
  await fitsTheScreen(page)
  await look('remind-te.png')
})

// access.spec.ts looks at every page, but it opens no sheet.
for (const [theme, size, lang] of [['light', 'standard', 'en'], ['dark', 'larger', 'te']] as const) {
  test(`every sheet for collecting can be used by everyone (${theme}, ${size} text, ${lang})`, async ({ page }) => {
    await page.addInitScript(([theme, size, lang]) => {
      localStorage.setItem('vaddi.theme', theme!); localStorage.setItem('vaddi.size', size!); localStorage.setItem('vaddi.language', lang!); sessionStorage.setItem('vaddi.sample', 'on')
    }, [theme, size, lang])
    await page.goto('/collect')
    const bell = page.locator('button:has(svg.lucide-bell)').filter({ visible: true })
    const [remind, record, note] = [0, 1, 2].map((i) => rows(page).first().getByRole('button').nth(i))
    const problems: string[] = []
    for (const [name, button] of Object.entries({ bell, remind, record, note })) {
      await button!.click()
      await expect(sheet(page)).toBeVisible()
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})))) // colours are only final when nothing fades
      const { violations } = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      problems.push(...violations.map((v) => `${name}: ${v.id} (${v.nodes.length}) ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary?.split('\n')[1]?.trim()}`))
      await fitsTheScreen(page).catch(() => problems.push(`${name}: wider than the screen`))
      await page.keyboard.press('Escape')
      await expect(sheet(page)).toBeHidden()
    }
    expect(problems).toEqual([])
  })
}
