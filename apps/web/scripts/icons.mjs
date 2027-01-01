/** Draws every icon of the web app and the phone apps from the mark. Run it again only when the mark changes: node scripts/icons.mjs */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const navy = '#10152e'
/** The mark of src/components/brand.tsx, 92 wide around 50,50: one wave around a circle, three times. */
const mark = [0, 1, 2].map((copy) => `M${Array.from({ length: 721 }, (_, i) => {
  const angle = (i / 720) * 2 * Math.PI, r = 33 + 13 * Math.sin(8 * angle + (copy / 3) * 2 * Math.PI)
  return `${(50 + r * Math.cos(angle)).toFixed(2)} ${(50 + r * Math.sin(angle)).toFixed(2)}`
}).join('L')}Z`).join('')
/** The mark in the middle of a square of `room`, on `ground` or on nothing. */
function draw({ room, ground, corner = 0, ink = '#d8b063', line = 3 }) {
  const edge = 50 - room / 2
  const box = ground ? `<rect x="${edge}" y="${edge}" width="${room}" height="${room}" rx="${corner}" fill="${ground}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${edge} ${edge} ${room} ${room}">${box}<path d="${mark}" fill="none" stroke="${ink}" stroke-width="${line}"/></svg>`
}

const web = '../public/icons/', android = '../../mobile/android/app/src/main/res/', ios = '../../mobile/ios/App/App/Assets.xcassets/'
const whole = { room: 140, ground: navy } // each system cuts its own shape out of these
const images = [
  [web + '192.png', 192, { room: 124, ground: navy, corner: 28 }],
  [web + '512.png', 512, { room: 124, ground: navy, corner: 28 }],
  [web + 'maskable.png', 512, whole],
  [web + 'badge.png', 96, { room: 100, ink: '#fff', line: 5 }], // Android shows only its shape, in one colour
  ['../src/app/apple-icon.png', 180, whole],
  // 108 units wide, of which Android promises to show the middle 66.
  [android + 'drawable-nodpi/ic_launcher_foreground.png', 432, { room: 180 }],
  [android + 'drawable-nodpi/ic_launcher_monochrome.png', 432, { room: 180, ink: '#fff' }],
  [android + 'drawable-nodpi/splash_icon.png', 1152, { room: 220 }],
  [android + 'drawable-xxxhdpi/ic_stat_vaddi.png', 96, { room: 100, ink: '#fff', line: 5 }],
  [ios + 'AppIcon.appiconset/AppIcon.png', 1024, whole],
  [ios + 'Splash.imageset/Splash.png', 360, { room: 100 }],
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [path, size, look] of images) {
  const file = fileURLToPath(new URL(path, import.meta.url))
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${draw(look)}`)
  mkdirSync(dirname(file), { recursive: true })
  await page.screenshot({ path: file, omitBackground: !look.ground || Boolean(look.corner) }) // Apple refuses an icon that could be see-through
}
await browser.close()
