import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const ci = Boolean(process.env.CI)
// UBAC_E2E_PORT lets a second worktree run its own server beside the default one.
const port = Number(process.env.UBAC_E2E_PORT ?? 4173)

export default defineConfig({
  testDir: './e2e',
  forbidOnly: ci,
  // CI shards by test instead of by file, which left one job with four times the work of another.
  // Every test opens its own page, so none depends on another of its file.
  fullyParallel: ci,
  // Without a GPU, two maps drawn at once starve each other past the time limits of the tests.
  ...(ci ? { workers: 1 } : {}),
  // New baselines are written, not failed; the update-screenshots workflow commits them.
  updateSnapshots: 'missing',
  retries: ci ? 1 : 0,
  reporter: ci
    ? [
        ['github'],
        ['html', { open: 'never' }],
        // Read by scripts/e2e-shard.mjs: the job summary and the timings.
        ['json', { outputFile: 'test-results/results.json' }],
      ]
    : 'list',
  // Baselines are per-platform: font rendering differs between Linux, macOS and Windows.
  // Only the Linux ones are committed (see .gitignore); CI and the update-screenshots
  // workflow run on ubuntu-latest, so those are the reference. Local runs write their own.
  snapshotPathTemplate:
    '{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}-{platform}{ext}',
  // The one time limit of a test: specs set none (`scripts/check-specs.mjs`). Well above the
  // slowest test measured, so that a slow runner does not fail a test that works.
  timeout: 240_000,
  // 60 s, not the default 5: a picture needs two identical screenshots in a row, and one of the
  // real map can take 12 s on a runner without a GPU.
  expect: {
    timeout: 60_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  use: {
    baseURL: `http://localhost:${port}`,
    // On CI only for the retry of a failed test: recording every test, to drop it when it passes,
    // costs time on a runner without a GPU.
    trace: ci ? 'on-first-retry' : 'retain-on-failure',
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      // Optional local override, e.g. when Playwright's browser download is blocked.
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    },
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `pnpm build && pnpm exec vite preview --port ${port} --strictPort`,
    // Serve the committed fixture archives at /slope-data/ and /basemap-data/, never the real folders.
    env: {
      // Compiles in the slope colour override that slope-colour.spec.ts uses; production builds lack it.
      VITE_TEST_HOOKS: '1',
      UBAC_SLOPE_DIR: fileURLToPath(new URL('./e2e/fixtures/slope', import.meta.url)),
      UBAC_BASEMAP_DIR: fileURLToPath(new URL('./e2e/fixtures/basemap', import.meta.url)),
    },
    url: `http://localhost:${port}`,
    reuseExistingServer: !ci,
    timeout: 120_000,
  },
})
