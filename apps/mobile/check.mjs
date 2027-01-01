/** Opens the pages in www/ the way an Android phone does, and checks what they ask of the phone. Run it after `npm run pages`. */
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices, expect } from '@playwright/test'

const at = (path) => fileURLToPath(new URL(path, import.meta.url)).replaceAll('\\', '/')
const read = (path) => readFileSync(at(path), 'utf8')
const HOME = 'https://localhost', packages = '../../node_modules/'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }

/** What the phone can do, read from the installed plugins, so that asking for something they do not have fails here too. */
const plugins = globSync(['@capacitor/android/capacitor', '@{capacitor,capgo,aparajita}/*/android'].map((path) => at(`${packages}${path}/src/main/**/*.{java,kt}`))).flatMap((file) => {
  const code = readFileSync(file, 'utf8'), plugin = /^@CapacitorPlugin\b(?:\(\s*name = "(\w+)")?/m.exec(code)
  if (!plugin) return []
  const own = [...code.matchAll(/@PluginMethod(?:\((?:returnType = )?PluginMethod\.RETURN_(\w+)\))?\s+(?:@\w+(?:\([^)]*\))?\s+)*(?:public void|(?:override )?fun) (\w+)\(/g)].map(([, type = 'PROMISE', name]) => ({ name, rtype: type.toLowerCase() }))
  return { name: plugin[1] ?? basename(file, extname(file)), methods: [...own, { name: 'addListener' }, { name: 'removeListener' }, ...['removeAllListeners', 'checkPermissions', 'requestPermissions'].map((name) => ({ name, rtype: 'promise' }))] }
})
const bridge = `
window.Capacitor = { DEBUG: false, isLoggingEnabled: false, Plugins: {} }
window.CapacitorNativeConfig = { cookiesEnabled: false, httpEnabled: false }
window.androidBridge = { postMessage: (call) => void askPhone(call).then((answer) => { if (answer) androidBridge.onmessage({ data: answer }) }) }
${read(`${packages}@capacitor/android/capacitor/src/main/assets/native-bridge.js`)}
Capacitor.PluginHeaders = ${JSON.stringify(plugins)}`

const browser = await chromium.launch()
/** One phone with the app freshly installed. `asked` is everything the pages asked it for. */
async function phone({ age = { status: 'NOT_APPLICABLE' }, older = '' } = {}) {
  const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } })
  const asked = [], problems = []
  await context.exposeBinding('askPhone', (_, message) => {
    const { pluginId, methodName, options, callbackId } = JSON.parse(message)
    asked.push({ what: `${pluginId}.${methodName}`, options, callbackId })
    if (methodName.endsWith('Listener')) return
    const data = pluginId === 'AgeRange' ? age : methodName === 'writeFile' ? { uri: `file:///cache/${options.path}` } : {}
    return JSON.stringify({ callbackId, success: true, data })
  })
  await context.addInitScript(older + bridge)
  await context.route('**', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== HOME) return route.abort() // no server here: these checks use the sample book
    // The phones' own rule: an address without an ending is the first page.
    const file = at(`www${extname(url.pathname) ? decodeURI(url.pathname) : '/index.html'}`)
    try {
      await route.fulfill({ body: readFileSync(file), contentType: types[extname(file)] })
    } catch {
      problems.push(`404 ${url.pathname}`)
      await route.fulfill({ status: 404 })
    }
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !/^https:\/\/(?!localhost)/.test(message.location().url)) problems.push(message.text()) })
  const count = (what) => asked.filter((call) => call.what === what).length
  return {
    page, count,
    last: (what) => asked.findLast((call) => call.what === what)?.options,
    back: () => page.evaluate((id) => window.androidBridge.onmessage({ data: JSON.stringify({ callbackId: id, success: true, save: true, data: { canGoBack: window.navigation.canGoBack } }) }),
      asked.findLast(({ what, options }) => what === 'App.addListener' && options.eventName === 'backButton').callbackId),
    async close(name) {
      assert.deepEqual(problems, [], name)
      await context.close()
      console.log(`ok  ${name}`)
    },
  }
}
const isOpen = (page) => expect(page.locator('#page h1, #page h2').first()).toBeVisible()
/** The same phone with the sample book open. */
async function visitor(path = '/?sample', options) {
  const visit = await phone(options)
  await visit.page.goto(HOME + path)
  await isOpen(visit.page)
  return visit
}
const ASKED = 'vaddi.age-asked'
const kept = (page) => page.evaluate((name) => localStorage.getItem(name), ASKED)

{
  const { page, count, back, close } = await visitor()
  await expect.poll(() => count('SplashScreen.hide')).toBe(1)
  const more = page.locator('button[aria-haspopup=dialog]', { hasText: 'More' }), links = page.locator('dialog a')
  await more.click()
  const places = await links.evaluateAll((all) => all.map((link) => link.getAttribute('href')))
  assert(places.length >= 7)
  await back()
  await expect(links).toHaveCount(0)
  for (const place of places) {
    await more.click()
    await page.locator(`dialog a[href="${place}"]`).click()
    await expect(page).toHaveURL(HOME + place)
    await isOpen(page)
  }
  await close('every page of the book opens, and the back button closes a sheet')
}
{
  const { page, count, back, close } = await visitor()
  await page.locator('nav a[href="/lent"]').last().click()
  await expect(page).toHaveURL(`${HOME}/lent`)
  await page.locator('#page a[href^="/lent?id="]').first().click()
  await expect(page).toHaveURL(/\/lent\?id=/)
  await back()
  await expect(page).toHaveURL(`${HOME}/lent`)
  await back()
  await expect(page).toHaveURL(`${HOME}/`)
  assert.equal(count('App.minimizeApp'), 0)
  await back()
  await expect.poll(() => count('App.minimizeApp')).toBe(1)
  await close('the back button goes back, and from the first page out of the app')
}
{
  const { page, last, count, close } = await visitor()
  await page.locator('button[aria-haspopup=dialog]', { hasText: 'More' }).click()
  await page.locator('dialog a[href="/history"]').click()
  await page.getByRole('button', { name: 'Download records' }).click()
  await expect.poll(() => count('Share.share')).toBe(1)
  const { directory, path, data } = last('Filesystem.writeFile')
  assert.equal(directory, 'CACHE')
  assert.match(path, /^shared\/vaddi.*\.csv$/)
  assert(Buffer.from(data, 'base64').length > 100)
  assert.deepEqual(last('Share.share').files, [`file:///cache/${path}`])
  await close('a download becomes a file that the phone offers to share')
}
{
  const { page, last, count, close } = await visitor()
  await page.evaluate(() => { document.title = 'Statement'; window.seen = []; for (const name of ['beforeprint', 'afterprint']) addEventListener(name, () => seen.push(name)); print() })
  await expect.poll(() => count('Printer.printWebView')).toBe(1)
  assert.equal(last('Printer.printWebView').name, 'Statement')
  await expect.poll(() => page.evaluate(() => window.seen)).toEqual(['beforeprint', 'afterprint'])
  await close('printing goes to the phone')
}
{
  const { page, close } = await visitor()
  await page.goto(`${HOME}/lent?id=5`)
  await expect(page).toHaveURL(`${HOME}/`)
  await isOpen(page)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('vaddi.asked')), '/lent?id=5')
  await close('another address starts at the first page, which knows where to go')
}
{
  const { page, count, close } = await visitor('/?sample', { age: { status: 'SHARING', ageLower: 18 } })
  await expect.poll(() => kept(page)).not.toBeNull()
  await page.reload()
  await isOpen(page)
  assert.equal(count('AgeRange.requestAgeRange'), 1)
  await close('an adult comes in, and is not asked again')
}
{
  const { page, count, close } = await phone({ age: { status: 'SHARING', ageLower: 13, ageUpper: 15 } })
  for (const time of [1, 2]) {
    await page.goto(`${HOME}/?sample`)
    await expect(page).toHaveURL(`${HOME}/adults.html`)
    await expect(page.getByRole('heading', { name: 'Vaddi is for adults' })).toBeVisible()
    assert.equal(count('AgeRange.requestAgeRange'), time)
  }
  assert.equal(await kept(page), null)
  await close('a child does not come in, and the answer is not kept')
}
{
  const { close } = await visitor('/?sample', { older: 'delete Map.groupBy;' })
  await close('the book opens on an older phone')
}
await browser.close()
