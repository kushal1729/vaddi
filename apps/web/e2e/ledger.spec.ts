import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const local = JSON.parse(readFileSync('amplify.local.json', 'utf8')).local
const mail: string = local.mail_url
const password = randomUUID()
const created: string[] = []
const user = (...args: string[]) => ['amplifygen3', 'local', 'backend', 'user', ...args]

/** The first link in the newest email to this address. */
async function emailedLink(email: string) {
  let link: string | undefined
  await expect.poll(async () => {
    const found = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()
    if (!found.messages?.length) return false
    const message = await (await fetch(`${mail}/api/v1/message/${found.messages[0].ID}`)).json()
    link = /https?:\/\/[^\s"<>)]+/.exec(message.Text)?.[0]
    return Boolean(link)
  }, { timeout: 15_000 }).toBe(true)
  return link!
}

/** A confirmed account, made without the sign-up screens. */
function account(name: string) {
  const email = `${name}-${randomUUID()}@example.com`
  created.push(email)
  execFileSync('aws', user('create', '--email', email, '--email-verified'), { input: password, stdio: ['pipe', 'ignore', 'pipe'] })
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
}

/** This day of the month, `months` ago, in India; capped at 28 so every month has it. */
function monthsAgo(months: number) {
  const now = new Date(Date.now() + 5.5 * 3600_000)
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, Math.min(now.getUTCDate(), 28))).toISOString().slice(0, 10)
}

const figure = (page: Page, label: string) => page.locator('dl > div', { hasText: label }).locator('dd')
const fitsTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

test.afterAll(() => {
  for (const email of created) execFileSync('aws', user('delete', '--email', email, '--yes'), { stdio: 'ignore' })
})

test('sign up, confirm the email, and choose a language', async ({ page, context }, info) => {
  const email = `asha-${randomUUID()}@example.com`
  created.push(email)
  await page.goto('/')
  await expect(page.getByRole('banner')).toHaveCSS('background-color', 'rgb(37, 43, 99)') // the stylesheet loaded
  await page.screenshot({ path: info.outputPath('sign-in.png'), fullPage: true })
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Your name').fill('Asha')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('heading', { name: 'Confirm your email' })).toBeVisible()
  await expect(page.getByText(`We sent a link to ${email}`)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open the test inbox' })).toHaveAttribute('href', mail)
  await expect(page.getByText(/^Send again in \d+ s$/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('confirm.png'), fullPage: true })
  const link = await emailedLink(email)
  await page.getByRole('button', { name: 'I have confirmed it' }).click()
  await expect(page.getByText('Not confirmed yet.')).toBeVisible()

  const inbox = await context.newPage()
  await inbox.goto('/?error=USER_NOT_FOUND')
  await expect(inbox.getByText('This link has expired')).toBeVisible()
  await inbox.goto(link)
  // Both tabs open the book: the one that waited, and the one the link opened.
  await expect(inbox.getByText('Your email is confirmed.')).toBeVisible()
  await expect(inbox.getByText('Add the money you have lent.')).toBeVisible()
  await expect(inbox).toHaveURL('/')
  await expect(page.getByText('Add the money you have lent.')).toBeVisible()
  await inbox.close()

  await page.getByLabel('Language').selectOption('te')
  await expect(page.getByRole('link', { name: 'ఇచ్చిన అప్పు రాయండి' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'te')
  await page.screenshot({ path: info.outputPath('empty-te.png'), fullPage: true })
  await page.getByLabel('భాష').selectOption('hi')
  await expect(page.getByRole('link', { name: 'दिया हुआ उधार लिखें' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'दिया हुआ उधार लिखें' })).toBeVisible()
  await fitsTheScreen(page)
})

test('lend out a gold loan, collect vaddi, pay the bank', async ({ page, browser }, info) => {
  await signIn(page, account('lender'))

  // A gold loan at 10.5%, interest every month.
  await page.getByRole('link', { name: 'Add a bank loan' }).click()
  await page.getByLabel('Bank or lender').fill('Sri Gold Finance')
  await page.getByLabel('Amount you owe (₹)').fill('1,00,000')
  await page.getByLabel('As on').fill(monthsAgo(2))
  await page.getByLabel('Interest rate (% a year)').fill('10.5')
  await page.getByLabel('How do you repay it?').selectOption('interest')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByRole('heading', { name: 'Sri Gold Finance' })).toBeVisible()
  await expect(page.getByText('₹1,00,000 not lent out')).toBeVisible()

  // Lent to Ravi at ₹2 vaddi.
  await page.getByRole('link', { name: 'Lent', exact: true }).click()
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill('రవి Kumar')
  await page.getByLabel('Phone (optional)').fill('98765 43210')
  await page.getByLabel('Amount lent (₹)').fill('1,00,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  await page.getByLabel('Date given').fill(monthsAgo(2))
  await page.getByLabel('Where did this money come from?').selectOption({ index: 1 })
  await page.getByLabel('Amount from this bank loan (₹)').fill('2,00,000')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('Only ₹1,00,000 can come from this bank loan.')).toBeVisible()
  await page.getByLabel('Amount from this bank loan (₹)').fill('')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByRole('heading', { name: 'రవి Kumar' })).toBeVisible()
  await expect(page.getByText('You keep ₹1,125 a month from this loan after paying the bank.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Remind on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/919876543210\?text=.*4%2C000/)

  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByText('₹2,000 comes in')).toBeVisible()
  await expect(page.getByText('₹875 goes to banks')).toBeVisible()
  await expect(page.getByText('₹1,125 left for you')).toBeVisible()
  await expect(page.getByRole('link', { name: /Kumar.*₹4,000.*Late since/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Sri Gold.*₹1,750.*Late since/ })).toBeVisible()
  await page.screenshot({ path: info.outputPath('home.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.getByLabel('Language').selectOption('te')
  await page.screenshot({ path: info.outputPath('home-te.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.getByLabel('భాష').selectOption('en')

  // The form offers what is due; one payment covers vaddi and some principal.
  await page.getByRole('link', { name: /Kumar/ }).click()
  await expect(page.getByLabel('Amount received (₹)')).toHaveValue('4,000')
  await page.getByLabel('Amount received (₹)').fill('10,000')
  await page.getByLabel('Paid towards').selectOption('both')
  await page.route('**/ledger_entries*', async (route) => {
    if (route.request().method() !== 'POST') return route.abort()
    await route.fetch()
    await route.abort() // it was stored, but the browser never hears so
  })
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('That did not save. Try again.')).toBeVisible()
  await page.unroute('**/ledger_entries*')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(figure(page, 'Vaddi due today')).toHaveText('₹0')
  await expect(page.getByLabel('Amount received (₹)')).toHaveValue('')
  await expect(page.getByRole('list').getByText('₹10,000')).toHaveCount(1)

  await page.getByRole('button', { name: 'Reverse' }).click()
  await page.getByLabel('Why is this entry wrong?').fill('Wrong person')
  await page.getByRole('button', { name: 'Reverse entry' }).click()
  await expect(page.getByText('Reversed: Wrong person')).toBeVisible()
  await expect(figure(page, 'Principal left')).toHaveText('₹1,00,000')
  await page.screenshot({ path: info.outputPath('lent.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.reload()
  await expect(page.getByText('Reversed: Wrong person')).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  await signIn(other, account('other'))
  await other.goto(page.url())
  await expect(other.getByText('There is no loan here.')).toBeVisible()
})

test('repay a home loan by EMI', async ({ page }, info) => {
  await signIn(page, account('emi'))
  await page.getByRole('link', { name: 'Add a bank loan' }).click()
  await page.getByLabel('Type of loan').selectOption('home')
  await page.getByLabel('Bank or lender').fill('Home Bank')
  await page.getByLabel('Amount you owe (₹)').fill('1,00,000')
  await page.getByLabel('As on').fill(monthsAgo(1))
  await page.getByLabel('Interest rate (% a year)').fill('12')
  await page.getByLabel('EMIs left').fill('12')
  await expect(page.getByText('Leave empty to use ₹8,884.88.')).toBeVisible()
  await page.getByLabel('EMI amount (₹)').fill('900')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('This EMI does not cover the interest.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('add-bank-loan.png'), fullPage: true })
  await page.getByLabel('EMI amount (₹)').fill('')
  await page.getByRole('button', { name: 'Save loan' }).click()

  await expect(page.getByText('0 of 12 paid')).toBeVisible()
  await expect(page.getByLabel('Amount paid (₹)')).toHaveValue('8,884.88')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('1 of 12 paid')).toBeVisible()
  await expect(page.getByText(/^Interest ₹1,\d{3}(\.\d+)?, principal ₹7,\d{3}(\.\d+)?$/)).toBeVisible()
  await page.getByRole('button', { name: 'Rate changed?' }).click()
  await page.getByLabel('New rate (% a year)').fill('12.5')
  await page.getByRole('button', { name: 'Save new rate' }).click()
  await expect(page.getByText(/^12\.5% from \d/)).toBeVisible()
  await expect(page.getByText('at 12.5% a year')).toBeVisible()
  await page.screenshot({ path: info.outputPath('owe.png'), fullPage: true })
  await fitsTheScreen(page)
})

test('keep a photo of the promissory note', async ({ page }, info) => {
  await signIn(page, account('proof'))
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Lakshmi')
  await page.getByLabel('Amount lent (₹)').fill('50,000')
  await page.getByLabel(/^Vaddi/).fill('1.5')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('No proof yet.')).toBeVisible()

  // A photo larger than the page keeps, so it must be shrunk.
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 4000
    const c = canvas.getContext('2d')!
    c.fillStyle = '#f4f0d8'; c.fillRect(0, 0, 3000, 4000)
    c.fillStyle = '#222'; c.font = '160px serif'; c.fillText('PROMISSORY NOTE  ₹50,000', 400, 600)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await page.getByLabel('Add photo or PDF').setInputFiles({ name: 'note.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
  await expect(page.getByText(/^note\.png, /)).toBeVisible()
  await page.getByRole('button', { name: 'View' }).click()
  const image = page.getByRole('dialog').getByRole('img')
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1650, 2200])
  await page.screenshot({ path: info.outputPath('proof.png') })
  await page.getByRole('button', { name: 'Close' }).click()

  await page.getByLabel('Add photo or PDF').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(4 * 1024 * 1024 + 1) })
  await expect(page.getByText('This PDF is over 4 MB.')).toBeVisible()
  await page.getByLabel('Add photo or PDF').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(page.getByText('This file could not be read.')).toBeVisible()

  const proofs = page.getByRole('region', { name: 'Proofs' })
  await proofs.getByRole('button', { name: 'Delete' }).click()
  await proofs.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No proof yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Delete this loan' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText('Add the money you have lent.')).toBeVisible()
})

test('a forgotten password can be reset', async ({ page }) => {
  const email = account('reset')
  await page.goto('/')
  await page.getByRole('button', { name: 'Forgot password' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('status')).toContainText(email)
  await page.goto(await emailedLink(email))
  await page.getByLabel('New password').fill(`${password}-new`)
  await page.getByRole('button', { name: 'Set password' }).click()
  await expect(page.getByText('Your new password is set.')).toBeVisible()
})
