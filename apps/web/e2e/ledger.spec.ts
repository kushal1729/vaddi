import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const local = JSON.parse(readFileSync('amplify.local.json', 'utf8')).local
const mail: string = local.mail_url
const password = randomUUID()
const created: string[] = []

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

async function signUp(page: Page, name: string) {
  const email = `${name}-${randomUUID()}@example.com`
  created.push(email)
  await page.goto('/')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText(`Open the link we sent to ${email}`)).toBeVisible()
  await page.goto(await emailedLink(email))
  await page.goto('/')
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
  await expect(signIn.or(page.getByRole('button', { name: 'Sign out' }))).toBeVisible()
  if (await signIn.isVisible()) {
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await signIn.click()
  }
  await expect(page.getByRole('heading', { name: 'Nothing lent yet' })).toBeVisible()
  return email
}

test.afterAll(() => {
  for (const email of created) {
    execFileSync('aws', ['amplifygen3', 'local', 'backend', 'user', 'delete', '--email', email, '--yes'], { stdio: 'ignore' })
  }
})

test('lend, collect, reverse, and keep it private', async ({ page, browser }, info) => {
  await signUp(page, 'asha')

  await expect(page.getByRole('banner')).toHaveCSS('background-color', 'rgb(156, 18, 48)') // the stylesheet loaded
  await page.getByRole('button', { name: 'Add a loan' }).click()
  await page.getByLabel('Name', { exact: true }).fill('రవి Kumar')
  await page.getByLabel('Amount lent (₹)').fill('1,00,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  // 60 days on the engine's 30-day months: two full months of ₹2,000.
  const now = new Date(Date.now() + 5.5 * 3600_000)
  const day = Math.min(now.getUTCDate(), 28)
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, day)).toISOString().slice(0, 10)
  const extra = Math.min(now.getUTCDate(), 30) - day
  await page.getByLabel('Date given').fill(start)
  await page.getByRole('button', { name: 'Save loan' }).click()

  const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
  const due = 4000 + Math.round(extra * 6666.6667) / 100
  await expect(page.getByRole('heading', { name: `You are owed ${rupees(100000 + due)}` })).toBeVisible()
  await page.screenshot({ path: info.outputPath('home.png'), fullPage: true })

  await page.getByRole('link', { name: /Kumar/ }).click()
  const figure = (label: string) => page.locator('dl > div', { hasText: label }).locator('dd')
  await expect(figure('Vaddi due today')).toHaveText(rupees(due))
  await page.getByLabel('Amount received (₹)').fill('1500')
  await page.getByLabel('Note (optional)').fill('Cash')
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expect(figure('Vaddi due today')).toHaveText(rupees(due - 1500))
  await expect(figure('Vaddi received so far')).toHaveText('₹1,500')
  await expect(page.getByLabel('Amount received (₹)')).toHaveValue('')

  await page.getByRole('button', { name: 'Reverse' }).click()
  await page.getByLabel('Why is this entry wrong?').fill('Wrong person')
  await page.getByRole('button', { name: 'Reverse entry' }).click()
  await expect(page.getByText('Reversed: Wrong person')).toBeVisible()
  await expect(figure('Vaddi due today')).toHaveText(rupees(due))
  await page.screenshot({ path: info.outputPath('loan.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await page.reload()
  await expect(page.getByText('Reversed: Wrong person')).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  await signUp(other, 'ravi')
  await other.goto(page.url())
  await expect(other.getByText('There is no loan here.')).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Know what each person owes you today.' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('sign-in.png'), fullPage: true })
})

test('a forgotten password can be reset', async ({ page }) => {
  const email = `reset-${randomUUID()}@example.com`
  created.push(email)
  execFileSync('aws', ['amplifygen3', 'local', 'backend', 'user', 'create', '--email', email], { input: password, stdio: ['pipe', 'ignore', 'pipe'] })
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
