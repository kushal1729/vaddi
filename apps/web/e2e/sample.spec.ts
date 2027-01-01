import { expect, test } from '@playwright/test'
import { fitsTheScreen, go } from './helpers'

test('a visitor looks around the sample book, and nothing leaves the browser', async ({ page }, info) => {
  const sent: string[] = []
  page.on('request', (request) => { if (request.method() !== 'GET' && !request.url().includes('/auth/')) sent.push(`${request.method()} ${request.url()}`) })
  await page.goto('/?sample')
  await expect(page.getByText('This is a sample book')).toBeVisible()
  await expect(page.getByText('Profit on interest each month')).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('sample-home.png'), fullPage: true })

  await go(page, '/lent')
  await expect(page.getByText('Ravi Kumar')).toHaveCount(2) // one name, two people, two loans
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('sample-lent.png'), fullPage: true })

  await page.reload() // stays in the sample
  await expect(page.getByText('This is a sample book')).toBeVisible()
  await expect(page.locator('a[href="/ask"], a[href="/settings"]')).toHaveCount(0)
  await page.goto('/settings')
  await expect(page.getByText('This needs a book of your own')).toBeVisible()

  await page.getByRole('button', { name: 'Create my own book' }).click()
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible()
  expect(sent).toEqual([])
})
