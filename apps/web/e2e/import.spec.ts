import { expect, test } from '@playwright/test'
import { account, cleanUp, fitsTheScreen, go, settings, signIn } from './helpers'

test.afterAll(cleanUp)

test('loans come in from a spreadsheet, and a whole book from a downloaded file', async ({ page, isMobile }, info) => {
  await signIn(page, account('import'))
  await settings(page, 'data')
  await page.getByRole('link', { name: 'Bring in your records' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Bring in your records' })).toBeVisible()
  await page.getByLabel('Choose a file').setInputFiles({ name: 'book.xlsx', mimeType: 'application/zip', buffer: Buffer.from('PK\u0003\u0004\0') })
  await expect(page.getByText('This file could not be read.')).toBeVisible()

  // Columns in someone's own order, with titles, a mistake, and two people who share a name.
  await page.getByLabel('Or copy the cells and paste them here').fill([
    'Borrower\tMobile\tDate\tPrincipal\tRate\tInterest paid up to\tVillage',
    'Ravi Kumar\t98765 43210\t15/01/2026\t1,00,000\t2\t15/11/2026\tNorth',
    'Ravi Kumar\t91234 56789\t01-Feb-2026\t50000\t1.5\t\tSouth',
    'ravi kumar\t+91 98765 43210\t2026-03-10\t25,000\t2,5\t\tNorth',
    'Lakshmi\t\t31/02/2026\t10000\t2\t\t',
  ].join('\n'))
  await expect(page.getByRole('button', { name: 'Add loans: 3' })).toBeVisible()
  await expect(page.getByText('Rows that will be left out: 1')).toBeVisible()
  await page.getByText('Rows that will be left out: 1').click()
  await expect(page.getByText('Row 5: the date given is missing, or is not a past date')).toBeVisible()
  await expect(page.getByText('98765 43210, 15 Jan 2026, paid up to 15 Nov 2026')).toBeVisible()
  await page.screenshot({ path: info.outputPath('import.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.getByRole('button', { name: 'Add loans: 3' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Lending' })).toBeVisible()
  await expect(page.getByText('Loan 1: ₹1,00,000 at ₹2 vaddi')).toBeVisible()
  await expect(page.getByText('Loan 3: ₹25,000 at ₹2.50 vaddi')).toBeVisible()

  if (isMobile) return
  await settings(page, 'data')
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download everything' }).click()
  const file = await (await saved).path()
  await go(page, '/settings')
  await page.goto('/import')
  await page.getByLabel('Choose a file').setInputFiles({ name: 'vaddi.json', mimeType: 'application/json', buffer: (await import('node:fs')).readFileSync(file) })
  await expect(page.getByText('This is a whole book. Loans: 3, people: 2, bank loans: 0, entries: 1.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Bring in this book' })).toBeDisabled() // not into a book that has loans

  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  await signIn(page, account('import'))
  await page.goto('/import')
  await page.getByLabel('Choose a file').setInputFiles({ name: 'vaddi.json', mimeType: 'application/json', buffer: (await import('node:fs')).readFileSync(file) })
  await page.getByRole('button', { name: 'Bring in this book' }).click()
  await expect(page.getByText('Profit on interest each month')).toBeVisible()
  await go(page, '/lent')
  await expect(page.getByText(/^Loan \d: /)).toHaveCount(3)
})
