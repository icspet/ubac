#!/usr/bin/env node
// Fails when the gzipped JS or CSS shipped by the web app grows past its budget.
// Raise a budget only in a PR that says why.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

// The JS is in two since 2026-12-31, with Alex's leave: what everyone waits for when the map opens,
// kept tight, and what is loaded only when a view, a line or a video asks for it.
const BUDGET_KB = { 'js on opening': 570, 'js later': 100, css: 30 }

/** The workers the map starts as it opens. No import names them, so they are listed here. */
const OPENING_WORKERS = ['map-worker-entry', 'maplibre-gl-worker']

const dist = process.argv[2] ?? 'apps/web/dist'
const assets = join(dist, 'assets')
const totals = { 'js on opening': 0, 'js later': 0, css: 0 }
const files = readdirSync(assets).filter((file) => /\.(m?js|css)$/.test(file))

/** The files the page asks for by itself: those of its HTML and all they import at once. */
const opening = new Set()
const open = (file) => {
  if (opening.has(file) || !files.includes(file)) return
  opening.add(file)
  if (file.endsWith('.css')) return
  const code = readFileSync(join(assets, file), 'utf8')
  for (const [, name] of code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+)["']/g)) open(name)
}
const page = readFileSync(join(dist, 'index.html'), 'utf8')
for (const [, name] of page.matchAll(/\/assets\/([^"]+\.js)"/g)) open(name)
if (opening.size === 0) throw new Error('No script found in index.html')
for (const worker of OPENING_WORKERS) {
  const found = files.filter((file) => file.startsWith(`${worker}-`))
  if (found.length !== 1) throw new Error(`${found.length} files for the worker ${worker}, not 1`)
  open(found[0])
}

/** In the diagnostics panel (`src/dev/`), which must not be in the public build. */
const PRIVATE = 'ubac-diagnostics'

let failed = false

for (const file of files) {
  const content = readFileSync(join(assets, file))
  const kind = file.endsWith('.css') ? 'css' : opening.has(file) ? 'js on opening' : 'js later'
  totals[kind] += gzipSync(content, { level: 9 }).length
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
    `${ok ? 'ok  ' : 'FAIL'} ${kind.padEnd(13)} ${kb.toFixed(1)} KB gzip (budget ${budget} KB)`,
  )
}
process.exit(failed ? 1 : 0)
