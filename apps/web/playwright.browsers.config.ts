import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

const { launchOptions: _chromiumOnly, ...use } = base.use ?? {}

/**
 * The main flows in the engines of Safari and Firefox (card #466): `.github/workflows/browsers.yml`.
 * The full suite, the baselines and the timings are Chromium's (`playwright.config.ts`). The tag
 * `@chromium` is for a test that needs a tool only Chromium has, or that times something;
 * `@chromium-phone`, for one that needs it only to drag with a finger or turn a wheel on a phone.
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
    'phone-sheet',
    'scale',
    'search',
    'shell',
    'track',
    'view-link',
    'views',
  ].map((name) => `${name}.spec.ts`),
  projects: [
    {
      // The names of the main suite, which some tests ask for.
      name: 'mobile',
      grepInvert: /@chromium|@computer-size|visual baseline/,
      // As tall as the phone of the main suite, where the tests put their taps.
      use: { ...devices['iPhone 13'], viewport: devices['Pixel 7'].viewport },
    },
    {
      name: 'desktop',
      grepInvert: /@chromium(?!-phone)|@phone-size|visual baseline/,
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
    },
  ],
})
