#!/usr/bin/env node
// Fails when the gzipped JS or CSS shipped by the web app grows past its budget.
// Raise a budget only in a PR that says why.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

// JS raised from 480 with Alex's leave, up to 500, for the sharing features: links, video, poster.
const BUDGET_KB = { js: 500, css: 30 }

const dist = process.argv[2] ?? 'apps/web/dist'
const assets = join(dist, 'assets')
const totals = { js: 0, css: 0 }
/** In the diagnostics panel (`src/dev/`), which must not be in the public build. */
const PRIVATE = 'ubac-diagnostics'
let failed = false

for (const file of readdirSync(assets)) {
  const ext = file.split('.').pop()
  if (ext !== 'js' && ext !== 'css') continue
  const content = readFileSync(join(assets, file))
  totals[ext] += gzipSync(content, { level: 9 }).length
  if (content.includes(PRIVATE)) {
    failed = true
    console.log(`FAIL ${file} has the diagnostics panel, which is for development only`)
  }
}

for (const [kind, bytes] of Object.entries(totals)) {
  const kb = bytes / 1024
  const budget = BUDGET_KB[kind]
  const ok = kb <= budget
  failed ||= !ok
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${kind.padEnd(3)} ${kb.toFixed(1)} KB gzip (budget ${budget} KB)`,
  )
}
process.exit(failed ? 1 : 0)
