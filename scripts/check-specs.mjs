#!/usr/bin/env node
// Rules every browser spec follows, so that CI stays fast without anyone having to remember:
// it says which map it draws, sets no time limit of its own (card #256) and saves no picture that
// nobody looks at (card #179).
import { readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const DIR = new URL('../apps/web/e2e/', import.meta.url)
/** Measures for minutes, so it sets its own limits. */
const OWN_LIMITS = 'perf.spec.ts'

export function specProblems(name, source) {
  const problems = []
  if (!/^test\.use\(\{ map: '(light|heights|real)' \}\)/m.test(source)) {
    problems.push(
      "say which map it draws: test.use({ map: 'light' }), 'heights' or 'real' (see e2e/test.ts)",
    )
  }
  if (/import \{[^}]*\btest\b[^}]*\} from '@playwright\/test'/.test(source)) {
    problems.push("import test from './test', not from '@playwright/test'")
  }
  const limit = /\btest\.(setTimeout|slow)\(|describe\.configure\([^)]*\btimeout\b/
  if (name !== OWN_LIMITS && limit.test(source)) {
    problems.push('set no time limit: the one limit is `timeout` in playwright.config.ts')
  }
  if (/\boutputPath\(/.test(source)) {
    problems.push('keep a picture to look at with `keepPicture` (e2e/test.ts), which CI skips')
  }
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let failed = false
  for (const name of readdirSync(DIR).filter((f) => f.endsWith('.spec.ts'))) {
    for (const problem of specProblems(name, readFileSync(new URL(name, DIR), 'utf8'))) {
      console.error(`apps/web/e2e/${name}: ${problem}`)
      failed = true
    }
  }
  if (failed) process.exit(1)
}
