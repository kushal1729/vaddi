import { defineConfig, devices } from '@playwright/test'

// Runs against the local stack: start `aws amplifygen3 local run` first.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  use: { baseURL: 'http://localhost:3000', screenshot: 'only-on-failure', actionTimeout: 10_000, permissions: ['microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } } }, // the narrowest common Android screen,
  ],
})
