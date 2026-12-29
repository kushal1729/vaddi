import { existsSync, readFileSync } from 'node:fs'
import type { NextConfig } from 'next'

/** Where the local stack catches email. Never set in a production build. */
function localMailUrl() {
  if (process.env.NODE_ENV !== 'development' || !existsSync('amplify.local.json')) return undefined
  return JSON.parse(readFileSync('amplify.local.json', 'utf8')).local?.mail_url
}

const nextConfig: NextConfig = {
  // Both would write an AGENTS.md into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false, // the badge covers the first tab on a phone; errors still show
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } } },
  headers: async () => [{ source: '/:path*', headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }, { key: 'Referrer-Policy', value: 'same-origin' }] }],
  env: {
    // Both are public by design; row-level security protects the data.
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
    LOCAL_MAIL_URL: localMailUrl(),
  },
}

export default nextConfig
