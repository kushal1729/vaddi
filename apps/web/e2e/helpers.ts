import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'

const local = JSON.parse(readFileSync('amplify.local.json', 'utf8')).local
export const mail: string = local.mail_url
export const password = randomUUID()
export const created: string[] = []
const user = (...args: string[]) => ['amplifygen3', 'local', 'backend', 'user', ...args]

/** The first link in the newest email to this address. */
export async function emailedLink(email: string) {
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
export function account(name: string) {
  const email = `${name}-${randomUUID()}@example.com`
  created.push(email)
  execFileSync('aws', user('create', '--email', email, '--email-verified'), { input: password, stdio: ['pipe', 'ignore', 'pipe'] })
  return email
}

export async function signIn(page: Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(place(page, '/settings')).toBeVisible()
}

/** This day of the month, `months` ago, in India; capped at 28 so every month has it. */
export function monthsAgo(months: number) {
  const now = new Date(Date.now() + 5.5 * 3600_000)
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, Math.min(now.getUTCDate(), 28))).toISOString().slice(0, 10)
}

export const figure = (page: Page, label: string) => page.locator('dl > div', { hasText: label }).locator('dd').first()
export const menu = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name, exact: true })
export const place = (page: Page, href: string) => page.locator(`a[href="${href}"]`).filter({ visible: true }).first()
export const choose = (page: Page, value: string) => page.locator(`label:has(input[value="${value}"])`).click()
/** Changes the language in settings, then returns to the overview. */
export async function language(page: Page, code: string) {
  await place(page, '/settings').click()
  await choose(page, code)
  await place(page, '/').click()
}
export const sheet = (page: Page) => page.getByRole('dialog')
// Compared with the device, not innerWidth: a phone zooms out to fit a page that is too wide, and innerWidth grows with it.
export const fitsTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

export function cleanUp() {
  for (const email of created.splice(0)) execFileSync('aws', user('delete', '--email', email, '--yes'), { stdio: 'ignore' })
}
/** Runs one statement on the local database and returns what the command printed. */
export const query = (sql: string) => execFileSync('aws', ['amplifygen3', 'local', 'db', 'query', sql], { encoding: 'utf8' })

/** A loan at ₹2 vaddi with one payment, so there is something to show, download and delete. */
export async function lendAndCollect(page: Page, borrower: string) {
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill(borrower)
  await page.getByLabel('Amount lent (₹)').fill('1,00,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  await page.getByLabel('Date given').fill(monthsAgo(2))
  await page.getByRole('button', { name: 'Save loan' }).click()
  await page.getByRole('button', { name: 'Record a payment' }).click()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(sheet(page)).toBeHidden()
}
