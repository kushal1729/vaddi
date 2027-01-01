import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { fitsTheScreen } from './helpers'

/** Everyone must be able to use it: the rules of WCAG 2.2 AA that a program can check, on every page, light and dark, at the largest text size. */
const pages = ['/', '/lent', '/lent?id=stall', '/lent?add', '/owe', '/owe?id=home', '/owe?add', '/people', '/people?id=ravi', '/collect', '/calendar', '/ahead', '/calculator', '/reports', '/reports?loan=shop', '/history', '/import']

for (const [theme, size, lang] of [['light', 'standard', 'en'], ['dark', 'larger', 'te']] as const) {
  test(`every page can be used by everyone (${theme}, ${size} text, ${lang})`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript(([theme, size, lang]) => {
      localStorage.setItem('vaddi.theme', theme!); localStorage.setItem('vaddi.size', size!); localStorage.setItem('vaddi.language', lang!); sessionStorage.setItem('vaddi.sample', 'on')
    }, [theme, size, lang])
    const problems: string[] = []
    for (const path of pages) {
      await page.goto(path)
      await expect(page.getByRole('main')).toBeVisible()
      await expect(page.locator('main h1, dialog[open] h2').first(), path).toBeVisible()
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})))) // colours are only final when nothing fades
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      problems.push(...violations.map((v) => `${path}: ${v.id} (${v.nodes.length}) ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary?.split('\n')[1]?.trim()}`))
      await fitsTheScreen(page).catch(() => problems.push(`${path}: wider than the screen`))
    }
    expect(problems).toEqual([])
  })
}

test('the front page can be used by everyone', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByLabel('Email')).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map((v) => `${v.id} ${v.nodes[0]!.target}`)).toEqual([])
})
