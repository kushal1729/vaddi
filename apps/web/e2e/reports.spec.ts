import { readFileSync } from 'node:fs'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { account, choose, cleanUp, figure, fitsTheScreen, monthsAgo, query, sheet, signIn } from './helpers'

test.afterAll(cleanUp)

/** A lender with both sides. Two borrowers share a name, one loan was lost, and one came back with vaddi that had joined it. Past days are fixed, so the figures of those years never change. */
async function lender(page: Page) {
  const email = account('reports')
  await signIn(page, email)
  query(`do $$
    declare who text := (select id from auth."user" where email = '${email}'); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
      gold uuid := gen_random_uuid(); wrong uuid := gen_random_uuid(); all_of_it uuid := gen_random_uuid();
    begin
      insert into public.lender_profiles (owner_id, business, phone, address, licence_no, broken_month) values (who, 'Sri Finance', '98480 12345', '12 Market Road, Guntur', 'ML 204', 'half')
        on conflict (owner_id) do update set business = excluded.business, phone = excluded.phone, address = excluded.address, licence_no = excluded.licence_no, broken_month = excluded.broken_month;
      insert into public.borrowers (id, owner_id, name, phone, place, language) values (a, who, 'lakshmi', '98765 43210', 'Tenali', 'te'), (b, who, 'lakshmi', null, null, null), (c, who, 'ravi', null, null, null), (d, who, 'sita', null, null, null);
      insert into public.loans (id, owner_id, borrower_id, principal_paise, annual_bps, start_date, pledged) values (a, who, a, 10000000, 2400, '2025-03-01', 'Gold chain, 20 grams');
      insert into public.loans (id, owner_id, borrower_id, principal_paise, annual_bps, start_date) values (b, who, b, 5000000, 2400, '2025-01-10');
      insert into public.loans (id, owner_id, borrower_id, principal_paise, annual_bps, start_date, compounding) values (c, who, c, 10000000, 2400, '2024-04-01', 'yearly');
      insert into public.loans (id, owner_id, borrower_id, principal_paise, annual_bps, start_date, ends_on, note_until) values (d, who, d, 10000000, 2400, '${monthsAgo(1)}', '${monthsAgo(-1)}', '${monthsAgo(-1)}');
      insert into public.rate_changes (owner_id, loan_id, annual_bps, changed_on) values (who, a, 1800, '2025-12-01');
      insert into public.bank_loans (id, owner_id, bank_name, kind, repayment, principal_paise, annual_bps, start_date, first_due_on) values (gold, who, 'Union Bank', 'gold', 'interest', 20000000, 1050, '2025-03-15', '2025-04-15');
      insert into public.ledger_entries (id, owner_id, loan_id, bank_loan_id, kind, amount_paise, paid_on, mode, payment_id) values
        (gen_random_uuid(), who, a, null, 'interest', 200000, '2025-03-31', 'cash', gen_random_uuid()),
        (gen_random_uuid(), who, a, null, 'interest', 200000, '2025-04-01', 'upi', gen_random_uuid()),
        (wrong, who, a, null, 'interest', 50000, '2025-06-01', 'cash', gen_random_uuid()),
        (gen_random_uuid(), who, a, null, 'principal', 4000000, '2025-10-01', 'bank', gen_random_uuid()),
        (gen_random_uuid(), who, a, null, 'interest', 1240000, '2025-12-01', null, gen_random_uuid()),
        (gen_random_uuid(), who, b, null, 'interest', 100000, '2025-02-10', null, gen_random_uuid()),
        (gen_random_uuid(), who, c, null, 'interest', 1488000, '2025-10-01', null, all_of_it),
        (gen_random_uuid(), who, c, null, 'principal', 12400000, '2025-10-01', null, all_of_it),
        (gen_random_uuid(), who, null, gold, 'interest', 525000, '2025-06-15', null, gen_random_uuid()),
        (gen_random_uuid(), who, null, gold, 'principal', 5000000, '2025-09-15', null, gen_random_uuid());
      insert into public.ledger_reversals (entry_id, owner_id, reason) values (wrong, who, 'Wrong amount');
      insert into public.closings (owner_id, loan_id, reason, closed_on) values (who, b, 'written_off', '2026-02-15'), (who, c, 'settled', '2025-10-01');
    end $$`)
  return email
}
/** Saves what a button downloads, and reads it. */
async function download(page: Page, info: TestInfo, button: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
  const path = info.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  return { name: file.suggestedFilename(), text: readFileSync(path, 'utf8') }
}
/** The row of a table, or on a phone of the list in its place. */
const row = (page: Page, text: string | RegExp) => page.locator('.figures tbody tr, ul[aria-label] > li').filter({ visible: true, hasText: text })
const largest = (page: Page) => page.addInitScript(() => localStorage.setItem('vaddi.size', 'larger'))

test('a year of the book, and a statement to print for a borrower', async ({ page }, info) => {
  test.setTimeout(90_000)
  const email = await lender(page)
  await page.goto('/reports?year=2025')
  await expect(page.getByText('1 Apr 2025 to 31 Mar 2026').filter({ visible: true })).toBeVisible()

  // 31 March is in the year before, 1 April in this one. A reversed entry is in neither.
  await expect(figure(page, 'Vaddi collected')).toHaveText('₹53,280')
  await expect(figure(page, 'Bank interest paid')).toHaveText('₹5,250')
  await expect(page.getByRole('region', { name: 'Left after bank interest' })).toContainText('₹48,030')
  await expect(page.getByRole('region', { name: 'Left after bank interest' })).toContainText(/Let go or lost₹62,500₹50,000 of it principal/)
  await expect(row(page, 'October 2025')).toContainText(/₹38,880.*₹1,40,000/)
  // One name, two people, two rows, told apart by the number of the loan.
  await expect(row(page, 'Lakshmi')).toHaveCount(2)
  await expect(row(page, /Lakshmi.*Loan 1/)).toContainText(/₹14,400.*₹40,000.*₹60,000/)
  await expect(row(page, /Lakshmi.*Loan 2/)).toContainText('₹62,500') // 13 months and 5 days: the broken month counts as a half
  await expect(row(page, /Ravi.*Loan 3/)).toContainText(/₹38,880.*₹1,00,000/) // the vaddi that joined the principal is vaddi
  await expect(row(page, 'Sita')).toHaveCount(0)
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('report.png'), fullPage: true })
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('main header').filter({ visible: true })).toHaveText(/^Sri Finance.*Report for 2025–261 Apr 2025 to 31 Mar 2026$/)
  await expect(page.getByRole('table').filter({ visible: true })).toHaveCount(3)
  if (info.project.name === 'desktop') await page.pdf({ path: info.outputPath('report.pdf'), preferCSSPageSize: true })
  await page.emulateMedia({ media: null })

  const file = await download(page, info, 'Download for Excel')
  expect(file.name).toBe('vaddi-2025-04-01-2026-03-31.csv')
  expect(file.text).toContain('"Loan 1: Lakshmi","14400.00","0.00","40000.00","0.00","60000.00"')
  expect(file.text).toContain('"Total","53280.00","5250.00","48030.00"')

  await page.getByRole('link', { name: 'Calendar year' }).click()
  await expect(page.getByText('1 Jan 2025 to 31 Dec 2025').filter({ visible: true })).toBeVisible()
  await expect(figure(page, 'Vaddi collected')).toHaveText('₹56,280')
  await page.getByRole('link', { name: 'Financial year' }).click()
  await page.getByRole('combobox', { name: 'Year' }).selectOption('2024–25')
  await expect(figure(page, 'Vaddi collected')).toHaveText('₹3,000')
  await expect(page).toHaveURL(/year=2024$/)

  // The statement opens in the borrower's language. The page around it stays in the lender's.
  await row(page, /Lakshmi.*Loan 1/).getByRole('link').click()
  const paper = page.locator('article')
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
  await expect(paper).toHaveAttribute('lang', 'te')
  await expect(paper).toContainText('స్టేట్‌మెంట్')
  await page.getByLabel('Language of this page').selectOption('en')
  await expect(paper).toContainText(/Sri Finance.*12 Market Road, Guntur98480 12345Licence.*ML 204.*StatementLoan 1Up to /)
  await expect(paper).toContainText(/Lakshmi.*Tenali98765 43210.*₹1,00,000.*1 Mar 2025.*₹2 vaddi \(24% a year\)₹1\.50 vaddi \(18% a year\) from 1 Dec 2025.*Gold chain, 20 grams/)

  // On a day in the past: only what had happened by then, with the lender's half month.
  await page.getByLabel('Up to', { exact: true }).fill('2025-10-11')
  await expect(paper).not.toContainText('from 1 Dec 2025')
  await expect(row(page, '1 Jun 2025').locator('s')).toHaveText(['Vaddi received', '₹500'])
  await expect(row(page, '1 Jun 2025')).toContainText('Removed, not counted')
  await expect(row(page, '1 Oct 2025')).toContainText(/₹40,000.*₹60,000/)
  await expect(row(page, /^Total/)).toContainText(/₹4,000.*₹40,000.*₹60,000/)
  const owed = page.getByRole('region', { name: 'Owed on 11 Oct 2025' })
  await expect(owed).toContainText(/₹60,000.*₹10,600.*₹70,600/)
  await expect(owed).toContainText('Counted from 1 Mar 2025: 7 months and 10 days, with 30 days to every month. The unfinished month is charged as half a month.')
  await expect(paper).toContainText('Borrower’s signature')
  await expect(paper).toContainText('Made with Vaddi on')
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('statement.png'), fullPage: true })

  // The PDF is named after the loan, and the page has its own name again afterwards.
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = document.title; dispatchEvent(new Event('afterprint')) } })
  await page.getByRole('button', { name: 'Print or save as PDF' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'Lakshmi, Loan 1, 2025-10-11')
  await expect(page).not.toHaveTitle(/Lakshmi/)

  // On paper there is only the statement, always with its table.
  await page.emulateMedia({ media: 'print' })
  await expect(paper.getByRole('table', { name: 'Passbook' })).toBeVisible()
  await expect(paper.getByRole('listitem').filter({ visible: true })).toHaveCount(0)
  for (const part of await page.locator('nav, button, select, input').all()) await expect(part).toBeHidden()
  await page.screenshot({ path: info.outputPath('statement-print.png'), fullPage: true })
  if (info.project.name === 'desktop') await page.pdf({ path: info.outputPath('statement.pdf'), preferCSSPageSize: true })
  await page.emulateMedia({ media: null })

  await page.getByLabel('Up to', { exact: true }).fill('2025-02-01')
  await expect(page.getByRole('alert').filter({ hasText: 'Choose a date from 1 Mar 2025' })).toBeVisible()

  // A loan that is over, with vaddi that joined its principal.
  await page.goto('/reports?year=2025')
  await row(page, /Ravi.*Loan 3/).getByRole('link').click()
  await expect(row(page, '1 Apr 2025')).toContainText(/Unpaid vaddi of ₹24,000 joined the principal.*₹1,24,000/)
  await expect(row(page, '1 Oct 2025')).toContainText(/₹14,880.*₹1,24,000.*₹0/)
  await expect(paper).toContainText('1 Oct 2025')
  await expect(paper).not.toContainText('Owed on')
  await page.goto('/reports?year=2025')
  await row(page, 'Union Bank').getByRole('link').click()
  await expect(paper).toContainText(/Union Bank.*₹2,00,000.*10\.5% a year/)
  await expect(paper).not.toContainText('signature') // a bank gives its own
  const bank = page.url()

  // In the list of all entries, money that was lost is not money paid out.
  await page.goto('/history')
  expect((await download(page, info, 'Download records')).text).toMatch(/"2026-02-15","Lakshmi","Lending","[^"]+","","","₹62,500"/)

  // Where the tax year starts on 6 April, the payment of 1 April is still in the year before, and the money is in pounds.
  query(`update public.lender_profiles set country = 'GB', time_zone = 'Europe/London' where owner_id = (select id from auth."user" where email = '${email}')`)
  await largest(page)
  await page.goto(bank)
  await expect(row(page, /^Total/).first()).toBeVisible()
  await fitsTheScreen(page)
  await page.goto('/reports?year=2025')
  await expect(page.getByText('6 Apr 2025 to 5 Apr 2026').filter({ visible: true })).toBeVisible()
  await expect(figure(page, 'Vaddi collected')).toHaveText('£51,280')
  await expect(row(page, 'From 6 Sept 2025')).toContainText('£38,880') // received on 1 October
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('report-gb.png'), fullPage: true })
})

test('what falls due each month, and a file for another calendar', async ({ page }, info) => {
  await lender(page)
  await page.goto('/calendar')
  await expect(page.getByText('Late from earlier months')).toBeVisible()
  await page.getByRole('link', { name: 'Month after' }).click()
  const last = monthsAgo(-1) // the day Sita returns the principal
  await expect(page).toHaveURL(new RegExp(`on=${last.slice(0, 7)}$`))
  await expect(figure(page, 'To collect')).toHaveText('₹1,02,900') // Lakshmi's ₹900 at the new rate, Sita's ₹2,000 and the principal
  await expect(figure(page, 'To pay')).toHaveText('₹1,312.50')
  await fitsTheScreen(page)
  await page.screenshot({ path: info.outputPath('calendar.png'), fullPage: true })

  let list = page.locator('section', { hasText: 'Promissory note runs out' }).filter({ visible: true })
  if (info.project.name === 'desktop') {
    await page.getByRole('link', { name: /Promissory note runs out/ }).click()
    list = sheet(page)
  }
  await expect(list.getByRole('listitem').filter({ hasText: 'Sita' })).toHaveText([ // early in a month others are due on the same day
    /Sita.*Loan 4: Vaddi.*₹2,000/, /Sita.*Loan 4: Principal, as agreed.*₹1,00,000/, /Sita.*Loan 4: Promissory note runs out/])
  await page.screenshot({ path: info.outputPath('calendar-day.png') })
  if (info.project.name === 'desktop') {
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toBeHidden()
  }

  const file = await download(page, info, 'Add to my calendar')
  expect(file.name).toMatch(/^vaddi-\d{4}-\d\d-\d\d\.ics$/)
  expect(file.text.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
  for (const line of file.text.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
  const events = file.text.replaceAll('\r\n ', '').split('BEGIN:VEVENT').slice(1)
  expect(new Set(events.map((event) => /UID:(.*)/.exec(event)![1])).size).toBe(events.length)
  expect(events.filter((event) => event.includes(`DTSTART;VALUE=DATE:${last.replaceAll('-', '')}`) && event.includes('Sita'))).toHaveLength(3)
  expect(file.text.replaceAll('\r\n ', '')).toContain('SUMMARY:Collect ₹1\\,00\\,000 from Sita')
  await expect(page.getByText('File saved.')).toBeVisible()

  await largest(page)
  await page.reload()
  await expect(figure(page, 'To collect')).toHaveText('₹1,02,900')
  await fitsTheScreen(page)
})

test('three small sums', async ({ page }, info) => {
  await page.addInitScript(() => sessionStorage.setItem('vaddi.sample', 'on'))
  await page.goto('/calculator')
  const tool = (name: string) => page.getByRole('region', { name })

  const between = tool('Interest between two dates')
  await between.getByLabel('From', { exact: true }).fill('2025-01-01')
  await between.getByLabel('To', { exact: true }).fill('2026-03-01')
  await expect(between).toContainText(/Interest₹28,00014 months.*₹1,28,000/)
  await expect(between.getByRole('status')).toHaveText(/₹28,000.*₹1,28,000/) // said once, after the typing
  await choose(page, 'joinsYearly')
  await expect(between).toContainText('₹28,960') // 24,000 joined after a year, then two months on 1,24,000
  await choose(page, 'staysSimple')
  await between.getByLabel('To', { exact: true }).fill('2025-02-11')
  for (const [way, interest] of [['days', '₹2,666.67'], ['half', '₹3,000'], ['full', '₹4,000']] as const) {
    await choose(page, way)
    await expect(between).toContainText(new RegExp(`Interest${interest.replace('.', '\\.')}1 month and 10 days`))
  }
  await choose(page, 'yearly') // the rate is written the other way, and the answer stays
  await expect(between.getByLabel(/a year/).last()).toHaveValue('24')
  await expect(between).toContainText('₹4,000')
  await between.getByLabel('Amount (₹)').fill('ten')
  await expect(between.getByLabel('Amount (₹)')).toHaveAttribute('aria-invalid', 'true')
  await expect(between).not.toContainText('₹4,000')

  const rates = tool('Vaddi and yearly rate')
  await expect(rates).toContainText(/You keep each month₹1,125Borrow ₹1,00,000 at 10\.5%, lend it at ₹2/)
  await rates.getByLabel(/^Vaddi/).fill('1.5')
  await expect(rates.getByLabel('Interest rate (% a year)')).toHaveValue('18')
  await rates.getByLabel('Interest rate (% a year)').fill('9')
  await expect(rates.getByLabel(/^Vaddi/)).toHaveValue('0.75')
  await expect(rates).toContainText('You lose each month₹125')

  const emi = tool('EMI on a loan')
  await expect(emi).toContainText('₹10,746.95')
  await emi.getByLabel('Months').fill('0')
  await expect(emi).toContainText('Enter the number of months, from 1 to 600.')
  await page.screenshot({ path: info.outputPath('calculator.png'), fullPage: true })
  await largest(page)
  await page.reload()
  await expect(emi).toContainText('₹10,746.95')
  await fitsTheScreen(page)
})
