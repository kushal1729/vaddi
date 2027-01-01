/** Makes the pages that go inside the phone apps, in www/. docs/mobile.md says what it needs and where that comes from. */
import { execFileSync } from 'node:child_process'
import { cpSync, globSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))
const web = at('../web/'), www = at('www/')

// Asked for by name: otherwise the addresses of a computer at home, in apps/web/.env.local, would end up in the app.
const { SITE_URL, AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY } = process.env
if (!SITE_URL?.startsWith('https://') || !AMPLIFY_BACKEND_URL?.startsWith('https://') || !AMPLIFY_BACKEND_PUBLISHABLE_KEY) {
  throw new Error('Set SITE_URL, AMPLIFY_BACKEND_URL (both https) and AMPLIFY_BACKEND_PUBLISHABLE_KEY. See "The values the app needs" in docs/mobile.md.')
}

execFileSync(process.execPath, [createRequire(`${web}package.json`).resolve('next/dist/bin/next'), 'build'], { cwd: web, stdio: 'inherit', env: { ...process.env, SITE_URL: new URL(SITE_URL).origin, APP_BUILD: '1' } })
rmSync(www, { recursive: true, force: true })
cpSync(`${web}out`, www, { recursive: true })
// On Windows, Next.js 16.5 makes folders of what should be one file name.
for (const file of globSync('**/__next.*/**/*.txt', { cwd: www })) renameSync(www + file, www + file.replace(/(?<=__next\..*)\\/g, '.'))

const servers = [SITE_URL, AMPLIFY_BACKEND_URL].map((address) => new URL(address).origin).join(' ')
const head = `<meta http-equiv="Content-Security-Policy" content="${[
  "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "media-src 'self' blob:",
  `connect-src 'self' blob: ${servers}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ')}"/>`
// The phones answer every address without an ending with the first page. So the app goes to the first page, and from there to where it was asked (src/components/phone.tsx).
+ `<script>if(location.pathname!=='/'&&!/\\.html$/.test(location.pathname)){sessionStorage.setItem('vaddi.asked',location.pathname.replace(/^\\/+/,'/')+location.search);window.stop();location.replace('/')}</script>`
// Keeps the page clear of the clock, the camera and the rounded corners. The colours under the clock follow the same rule as matchBars() in src/lib/phone.ts.
+ `<style>@media screen{
body{padding-inline:env(safe-area-inset-left) env(safe-area-inset-right)}
body::before{content:"";position:fixed;inset:0 0 auto;z-index:30;height:env(safe-area-inset-top)}
body:has(#page)::before{background:var(--color-surface)}
body:not(:has(#page)):has(.vault,[data-cover])::before{background:var(--color-vault)}
body:not(:has(#page)) .vault{border-top:env(safe-area-inset-top) solid transparent}
}</style>`

const start = '<meta charSet="utf-8"/>'
for (const file of globSync('**/*.html', { cwd: www })) {
  const page = readFileSync(www + file, 'utf8')
  if (!page.includes(start)) throw new Error(`${file} does not begin as expected, so it would be without its security policy`)
  writeFileSync(www + file, page.replace(start, () => start + head))
}

// One version for the website and both phone apps. android/app/build.gradle reads it by itself.
const { version } = JSON.parse(readFileSync(`${web}package.json`, 'utf8'))
const [major, minor, patch] = version.split('.').map(Number)
const project = at('ios/App/App.xcodeproj/project.pbxproj')
writeFileSync(project, readFileSync(project, 'utf8').replace(/(MARKETING_VERSION = ).*;/g, `$1${version};`).replace(/(CURRENT_PROJECT_VERSION = ).*;/g, `$1${major * 10000 + minor * 100 + patch};`))
