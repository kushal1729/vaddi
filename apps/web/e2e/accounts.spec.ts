import { randomInt, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { account, cleanUp, fitsTheScreen, openBook, password, settings, signIn, withoutApp } from './helpers'

test.afterAll(cleanUp)
// Tries are counted for each address for 15 minutes, so every run comes from another one.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` } })

const number = () => `9${String(randomInt(1e9)).padStart(9, '0')}`
const spaced = (digits: string) => `${digits.slice(0, 5)} ${digits.slice(5)}`

test('sign in with a phone number', async ({ page, request }, info) => {
  const email = account('by-phone'), mine = number()
  await signIn(page, email)
  await settings(page, 'profile')
  // What cannot be changed is text, not a box that looks as if it could.
  await expect(page.getByText(email)).toBeVisible()
  await expect(page.getByLabel('Email')).toHaveCount(0)
  await page.getByLabel('Phone (optional)').fill('12345')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Check the phone number.')).toBeVisible()
  await page.getByLabel('Phone (optional)').fill(spaced(mine))
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Phone (optional)')).toHaveValue(`+91${mine}`)
  await page.screenshot({ path: info.outputPath('profile.png'), fullPage: true })
  await fitsTheScreen(page)

  // A stranger has entered the same number. The password decides whose book opens.
  const { db } = await withoutApp(account('same-number'))
  const theirs = randomUUID()
  expect((await db.auth.changePassword({ currentPassword: password, newPassword: theirs })).error).toBeNull()
  expect((await db.from('sign_in_phones').insert({ phone: `91${mine}` })).error).toBeNull()

  await page.goto('/settings')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  const enter = async (who: string, secret: string) => {
    await page.getByLabel('Email or phone number').fill(who)
    await page.getByLabel('Password').fill(secret)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await enter('hello', password)
  await expect(page.getByText('Type your email address, or your whole phone number.')).toBeVisible()
  await enter(spaced(mine), 'not the password')
  await expect(page.getByText('do not match')).toBeVisible()
  await page.screenshot({ path: info.outputPath('sign-in.png') })
  await enter(`0${mine}`, password)
  await openBook(page)
  await settings(page, 'profile')
  await expect(page.getByText(email)).toBeVisible()

  // Looking up a number leaves no extra sign-in behind, says nothing about strangers, and ends after ten tries.
  const ask = (phone: string, secret: string) => request.post('/api/phone-sign-in', { data: { phone, password: secret } })
  const sessions = async () => (await db.auth.listSessions()).data!.sessions.length
  const before = await sessions()
  const right = await ask(`+91 ${mine}`, theirs)
  expect([right.status(), await right.json()]).toEqual([200, { email: (await db.auth.getSession()).data!.session!.user.email }])
  expect(await sessions()).toBe(before)
  const nobody = await ask(number(), password), wrong = await ask(mine, 'wrong')
  expect([nobody.status(), await nobody.text()]).toEqual([wrong.status(), await wrong.text()])
  const answers = []
  for (let i = 0; i < 8; i++) answers.push((await ask(i % 2 ? mine : `91${mine}`, 'wrong')).status())
  expect(answers[0]).toBe(401)
  expect(answers.at(-1)).toBe(429)
  expect((await ask(mine, theirs)).status()).toBe(429)
  for (const odd of [{}, { phone: 5, password: [] }, { phone: '%', password }, { phone: '9'.repeat(5000), password }, { phone: mine, password: 'x'.repeat(5000) }]) expect((await request.post('/api/phone-sign-in', { data: odd })).status(), JSON.stringify(odd).slice(0, 60)).toBe(401)
})
