import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5190/static/app/'

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.mjs',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: process.env.CI ? 1 : undefined,
  use: { baseURL },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    // Allow a running `npm run dev`.
    command: 'npm run dev -- --port 5190 --bypass-lock',
    url: baseURL,
  },
})
