import { existsSync, readFileSync } from 'node:fs'
import type { NextConfig } from 'next'
import { version } from './package.json'

const dev = process.env.NODE_ENV === 'development'
const inApp = process.env.APP_BUILD === '1' // the pages that go inside the phone app: see docs/mobile.md
if (inApp && !process.env.SITE_URL?.startsWith('https://')) throw new Error('The phone app needs SITE_URL, the https address of the website it talks to')

/** Where the local stack catches email. Never set in a production build. */
function localMailUrl() {
  if (!dev || !existsSync('amplify.local.json')) return undefined
  return JSON.parse(readFileSync('amplify.local.json', 'utf8')).local?.mail_url
}

const backend = process.env.AMPLIFY_BACKEND_URL ? new URL(process.env.AMPLIFY_BACKEND_URL).origin : ''
/** What a page may load, and who it may talk to. Pages are made while building, so their small inline scripts cannot carry a one-time code. */
const contentPolicy = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "media-src 'self' blob:", "font-src 'self'", `connect-src 'self' ${backend}${dev ? ' ws:' : ''}`,
  "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')
const closed = ['geolocation', 'payment', 'usb', 'bluetooth', 'serial', 'hid', 'midi', 'display-capture', 'accelerometer', 'gyroscope', 'magnetometer']
const everywhere = {
  'Content-Security-Policy': contentPolicy,
  'Permissions-Policy': ['camera=(self)', 'microphone=(self)', ...closed.map((name) => `${name}=()`)].join(', '),
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  ...(dev ? {} : { 'Strict-Transport-Security': 'max-age=31536000' }),
}
const rule = (source: string, headers: Record<string, string>) => ({ source, headers: Object.entries(headers).map(([key, value]) => ({ key, value })) })

const nextConfig: NextConfig = {
  // Both would write an AGENTS.md into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false, reactDebugChannel: false }, // the second: in development, a page kept by the service worker would wait for the server
  devIndicators: false, // the badge covers the first tab on a phone; errors still show
  distDir: process.env.NEXT_DIST_DIR, // for a build beside a running development server
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } } },
  // In the phone app there is no server. The server's own files (.ts) are left out, two pages of its own (.app.tsx) come in, and apps/mobile adds the policy.
  ...(inApp ? { output: 'export', pageExtensions: ['app.tsx', 'tsx'], images: { unoptimized: true } } : {
    headers: async () => [
      rule('/:path*', everywhere),
      rule('/((?!connect$).*)', { 'Cross-Origin-Opener-Policy': 'same-origin' }), // an AI app may open /connect in a small window and wait for it to come back
    ],
  }),
  env: {
    // Both are public by design; row-level security protects the data.
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
    LOCAL_MAIL_URL: localMailUrl(),
    // Who runs this copy of the app, for the legal and help pages. Set them where it is deployed.
    OPERATOR_NAME: process.env.OPERATOR_NAME,
    OPERATOR_ADDRESS: process.env.OPERATOR_ADDRESS,
    SUPPORT_EMAIL: process.env.SUPPORT_EMAIL,
    PUSH_PUBLIC_KEY: process.env.PUSH_PUBLIC_KEY,
    APP_VERSION: version,
    APP_BUILD: process.env.APP_BUILD ?? '',
    ...(inApp && { SITE_URL: process.env.SITE_URL }), // the website reads its own while running
  },
}

export default nextConfig
