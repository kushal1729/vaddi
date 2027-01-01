/** Takes the pictures for Google Play and the App Store (docs/store/screenshots.md) from the sample book, into shots/. The local site must be running. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))
const site = 'http://localhost:3000', shots = at('../shots/')
const languages = ['en', 'te', 'hi']
const sizes = { google: [360, 640], 'iphone-6.3': [402, 874], 'iphone-6.9': [440, 956] } // drawn three times as sharp

/** In the order of the store page. Each opens a screen and leaves it the way it should look. */
const screens = {
  overview: (page) => page.goto('/'),
  collections: (page) => page.goto('/collect'),
  loan: async (page) => {
    await page.goto('/lent?id=shop')
    await page.locator('section[aria-labelledby=passbook]').evaluate((passbook) => passbook.scrollIntoView())
  },
  person: async (page) => {
    await page.goto('/people?id=imran')
    await page.locator('section[aria-labelledby=score]').evaluate((score) => score.scrollIntoView())
  },
  projections: (page) => page.goto('/ahead'),
  // In Telugu, whatever language the app is in: it writes to people in their own.
  reminder: async (page) => {
    await page.goto('/collect')
    await page.locator('li:has(a[href="/lent?id=stall"]) button').first().click()
    await page.locator('dialog textarea[lang=te]').waitFor()
  },
  statement: async (page) => {
    await page.goto('/reports?loan=shop')
    await page.locator('article').evaluate((paper) => paper.scrollIntoView())
  },
  // Nobody is signed in: the lock is shown before the app asks the server who is there.
  lock: async (page) => {
    await page.addInitScript(() => {
      localStorage.setItem('vaddi.owner', JSON.stringify({ id: 'me', name: 'Sample', email: '' }))
      localStorage.setItem('vaddi.lock', JSON.stringify({ owner: 'me', salt: '', hash: '', after: '2', tries: 0, until: 0 }))
    })
    await page.route((url) => url.origin !== site, (route) => route.abort())
    await page.goto('/')
    await page.locator('#pin').fill('4826')
  },
}

const browser = await chromium.launch()
mkdirSync(shots, { recursive: true })
writeFileSync(`${shots}.gitignore`, '*\n')
for (const [size, [width, height]] of Object.entries(sizes)) for (const language of languages) {
  const context = await browser.newContext({ baseURL: site, viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'en-IN', timezoneId: 'Asia/Kolkata' })
  await context.addInitScript((language) => { localStorage.setItem('vaddi.language', language); sessionStorage.setItem('vaddi.sample', 'on') }, language)
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date().setUTCHours(5, 30)) // 11 in the morning there: at night the app warns before it writes to anyone
  for (const [i, [name, open]] of Object.entries(screens).entries()) {
    await open(page)
    await page.addStyleTag({ content: '[role=note] { display: none }' }) // what only the sample book says
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${shots}${size}/${language}/${i + 1}-${name}.png` })
  }
  await context.close()
}

// Google's banner, one for each language, with the line under the name from the store texts.
const lines = [...readFileSync(at('../../../docs/store/listing.md'), 'utf8').matchAll(/^\*\*Subtitle \(Apple\):\*\* (.+)$/gm)].map(([, line]) => line)
const mark = `data:image/png;base64,${readFileSync(at('../../mobile/android/app/src/main/res/drawable-nodpi/splash_icon.png'), 'base64')}`
const page = await browser.newPage({ baseURL: site, viewport: { width: 1024, height: 500 } })
await page.goto('/privacy') // for the app's own letters and colours
await page.waitForLoadState('networkidle')
for (const [i, language] of languages.entries()) {
  await page.evaluate(({ line, mark, language }) => {
    document.body.innerHTML = `<div lang="${language}" style="position:fixed;inset:0;z-index:99;display:grid;align-content:center;gap:1rem;padding-left:5rem;overflow:hidden;background:#10152e;color:#fff">
      <img alt="" src="${mark}" style="position:absolute;right:-22rem;top:-20rem;width:71rem">
      <p translate="no" style="font-size:6rem;line-height:1;font-weight:700;letter-spacing:-.03em">Vaddi</p><p style="max-width:27rem;font-size:2rem;line-height:1.35">${line}</p></div>`
  }, { line: lines[i], mark, language })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${shots}google/${language}/banner.png` })
}
copyFileSync(at('../public/icons/maskable.png'), `${shots}google/icon.png`) // Google rounds its corners itself
await browser.close()
