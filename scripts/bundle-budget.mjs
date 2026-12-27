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

for (const file of readdirSync(assets)) {
  const ext = file.split('.').pop()
  if (ext !== 'js' && ext !== 'css') continue
  totals[ext] += gzipSync(readFileSync(join(assets, file)), { level: 9 }).length
}

let failed = false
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
