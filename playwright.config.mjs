import { defineConfig } from '@playwright/test'
// Smoke journeys against a real board in a blank temp project. Uses the installed Google Chrome (no browser download).
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/ramdisk.mjs',
  timeout: 90_000,
  workers: 1,
  expect: { timeout: 20_000 },   // bd calls are serialized and the first one after `bd init` is slow
  reporter: 'list',
  use: { actionTimeout: 8000, channel: 'chrome', viewport: { width: 1500, height: 900 }, headless: true },
})
