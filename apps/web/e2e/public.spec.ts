import { expect, test } from '@playwright/test'
import { account, cleanUp, fitsTheScreen, settings, signIn } from './helpers'

test.afterAll(cleanUp)

test('the public pages can be read without an account, in every language', async ({ page }, info) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'About this app' }).getByRole('link')).toHaveCount(4)
  for (const [path, title, telugu] of [['/privacy', 'Privacy notice', 'గోప్యతా ప్రకటన'], ['/terms', 'Terms of use', 'వాడుక నిబంధనలు'], ['/support', 'Help', 'సహాయం'], ['/delete-account', 'Delete your account', 'మీ ఖాతా తొలగించండి']] as const) {
    await page.goto(path)
    await expect(page).toHaveTitle(`${title} · Vaddi`)
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByRole('note')).toBeVisible() // nobody has said yet who runs this copy, and the page must not hide that
    await expect(page.locator('body')).not.toContainText(/[{}]|undefined/)
    await fitsTheScreen(page)
    await page.screenshot({ path: info.outputPath(`${path.slice(1)}.png`), fullPage: true })
    await page.getByLabel('Language').selectOption('te')
    await expect(page.getByRole('heading', { level: 1, name: telugu })).toBeVisible()
    await fitsTheScreen(page)
    await page.screenshot({ path: info.outputPath(`${path.slice(1)}-te.png`) })
    await page.getByLabel('భాష').selectOption('en')
  }
})

test('a link in the contents leads to its part', async ({ page }) => {
  await page.goto('/privacy')
  const short = page.locator('summary', { hasText: 'On this page' })
  if (await short.isVisible()) await short.click()
  await page.getByRole('link', { name: 'If your details are in someone’s book' }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { name: 'If your details are in someone’s book' })).toBeInViewport()
})

test('help answers questions and takes a message', async ({ page }, info) => {
  await signIn(page, account('help'))
  await settings(page, 'help')
  await page.getByText('I made a mistake in an entry').click()
  await expect(page.getByText('The old one stays in the passbook, crossed out')).toBeVisible()
  await page.getByText('A privacy request', { exact: true }).click()
  await expect(page.getByText('We answer within one month.')).toBeVisible()
  await page.getByLabel('Your message').fill('Please send me a copy of what you keep.')
  await page.screenshot({ path: info.outputPath('help.png'), fullPage: true })
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByText('Sent. Thank you for writing.')).toBeVisible()
  await expect(page.getByLabel('Your message')).toHaveValue('')
  await fitsTheScreen(page)
})
