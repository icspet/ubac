import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

const { launchOptions: _chromiumOnly, ...use } = base.use ?? {}

/**
 * The main flows in the engines of Safari and Firefox (card #466): `.github/workflows/browsers.yml`.
 * The full suite, the baselines and the timings are Chromium's (`playwright.config.ts`). A test that
 * needs a tool only Chromium has carries the tag `@chromium`.
 */
export default defineConfig({
  ...base,
  use,
  testMatch: [
    'credit',
    'draw',
    'export',
    'find-your-way',
    'panels',
    'scale',
    'search',
    'shell',
    'track',
    'view-link',
    'views',
  ].map((name) => `${name}.spec.ts`),
  projects: [
    {
      name: 'safari-phone',
      grepInvert: /@chromium|@computer-size|visual baseline/,
      use: { ...devices['iPhone 13'] },
    },
    {
      name: 'firefox',
      grepInvert: /@chromium|@phone-size|visual baseline/,
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
    },
  ],
})
