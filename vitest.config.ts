import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)) } },
  test: { exclude: ['**/node_modules/**', 'apps/web/e2e/**'] }, // those run in a browser, with Playwright
})
