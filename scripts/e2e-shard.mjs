#!/usr/bin/env node
// Deals the browser tests out to CI parts by measured time, and reports how long they took.
//   node scripts/e2e-shard.mjs run 3/16                  runs part 3 of 16
//   node scripts/e2e-shard.mjs report <results.json>     markdown for the job summary
//   node scripts/e2e-shard.mjs timings <folder>          rewrites apps/web/e2e/timings.json
//
// Refresh the timings from a full run of CI:
//   gh run download <run id> --dir <new folder> --pattern 'playwright-report-*'
//   node scripts/e2e-shard.mjs timings <new folder>
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const WEB = fileURLToPath(new URL('../apps/web/', import.meta.url))
const TIMINGS = join(WEB, 'e2e', 'timings.json')

/** Seconds of tests a part should stay under, and a single test. Over it, CI warns. */
export const PART_BUDGET = 360
export const TEST_BUDGET = 90

/**
 * Every test of a Playwright JSON report, as `{ id, seconds }`. The id is the line that
 * `--test-list` takes; `seconds` counts the retries, and is 0 in a listing.
 */
export function testsOf(report) {
  const found = []
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const id = [`[${test.projectName}]`, spec.file, ...titles, spec.title].join(' › ')
        const seconds = (test.results ?? []).reduce((sum, r) => sum + r.duration, 0) / 1000
        found.push({ id, seconds })
      }
    }
    for (const child of suite.suites ?? []) walk(child, [...titles, child.title])
  }
  // The outer suite of each file is the file itself, which the id already has.
  for (const file of report.suites) walk(file, [])
  return found
}

export function median(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 1
}

/** `parts` lists of ids: longest test first, each to the part with the least time so far. */
export function assign(ids, timings, parts) {
  const unknown = median(Object.values(timings))
  const time = (id) => timings[id] ?? unknown
  const bins = Array.from({ length: parts }, () => ({ seconds: 0, ids: [] }))
  for (const id of [...ids].sort((a, b) => time(b) - time(a) || (a < b ? -1 : 1))) {
    const bin = bins.reduce((least, next) => (next.seconds < least.seconds ? next : least))
    bin.ids.push(id)
    bin.seconds += time(id)
  }
  return bins
}

/** Throws unless `found` holds each of `expected` once and nothing else. */
export function checkSame(expected, found, what) {
  const count = new Map()
  for (const id of found) count.set(id, (count.get(id) ?? 0) + 1)
  const wrong = [
    ...expected.filter((id) => !count.has(id)).map((id) => `missing: ${id}`),
    ...[...count].filter(([, n]) => n > 1).map(([id]) => `twice: ${id}`),
    ...[...count.keys()].filter((id) => !expected.includes(id)).map((id) => `unexpected: ${id}`),
  ]
  if (new Set(expected).size !== expected.length) wrong.push('two tests share a name')
  if (wrong.length) throw new Error(`${what}:\n${wrong.slice(0, 20).join('\n')}`)
}

export function report(results, part) {
  const tests = testsOf(results).sort((a, b) => b.seconds - a.seconds)
  const total = tests.reduce((sum, t) => sum + t.seconds, 0)
  const warnings = []
  if (total > PART_BUDGET) {
    warnings.push(
      `${part}: ${Math.round(total)} s of tests, over the ${PART_BUDGET} s of a part. Refresh the timings, make the slow tests lighter or add a part.`,
    )
  }
  for (const t of tests.filter((t) => t.seconds > TEST_BUDGET)) {
    warnings.push(`${Math.round(t.seconds)} s, over the ${TEST_BUDGET} s of a test: ${t.id}`)
  }
  const summary = [
    `### ${part}: ${tests.length} tests, ${Math.round(total)} s`,
    '',
    '| Seconds | Test |',
    '| ---: | --- |',
    ...tests.slice(0, 10).map((t) => `| ${t.seconds.toFixed(1)} | ${t.id.replaceAll('|', '/')} |`),
    '',
  ].join('\n')
  return { summary, warnings }
}

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const cli = () => join(WEB, 'node_modules', '@playwright', 'test', 'cli.js')

/** The ids Playwright itself would run with these arguments. */
function list(args = []) {
  const out = execFileSync(
    process.execPath,
    [cli(), 'test', '--list', '--reporter=json', ...args],
    { cwd: WEB, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  return testsOf(JSON.parse(out)).map((t) => t.id)
}

function run(part) {
  const [index, parts] = part.split('/').map(Number)
  if (!(index >= 1 && index <= parts)) throw new Error(`Not a part: ${part}`)
  const all = list()
  const bins = assign(all, json(TIMINGS), parts)
  checkSame(
    all,
    bins.flatMap((b) => b.ids),
    'The parts do not hold every test once',
  )
  const mine = bins[index - 1]
  mkdirSync(join(WEB, 'test-lists'), { recursive: true })
  const file = join(WEB, 'test-lists', `part-${index}.txt`)
  writeFileSync(file, `${mine.ids.join('\n')}\n`)
  // Playwright matches the lines by itself: it must pick exactly the tests of this part.
  checkSame(mine.ids, list([`--test-list=${file}`]), 'Playwright picks other tests than the part')
  console.log(
    `Part ${part}: ${mine.ids.length} of ${all.length} tests, about ${Math.round(mine.seconds)} s`,
  )
  const done = spawnSync(process.execPath, [cli(), 'test', `--test-list=${file}`], {
    cwd: WEB,
    stdio: 'inherit',
  })
  process.exit(done.status ?? 1)
}

function timings(folder) {
  const seconds = {}
  const files = readdirSync(folder, { recursive: true }).filter((f) => f.endsWith('results.json'))
  if (!files.length) throw new Error(`No results.json under ${folder}`)
  for (const file of files) {
    for (const t of testsOf(json(join(folder, file)))) {
      // Skipped tests take no time; the median of the others would be wrong for them.
      seconds[t.id] = Math.round(t.seconds * 10) / 10
    }
  }
  const sorted = Object.fromEntries(Object.entries(seconds).sort(([a], [b]) => (a < b ? -1 : 1)))
  writeFileSync(TIMINGS, `${JSON.stringify(sorted, null, 2)}\n`)
  console.log(`${files.length} reports, ${Object.keys(sorted).length} tests`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, argument] = process.argv.slice(2)
  if (command === 'run') run(argument)
  else if (command === 'timings') timings(argument)
  else if (command === 'report') {
    const { summary, warnings } = report(json(argument), process.argv[4] ?? 'Part')
    for (const warning of warnings) console.error(`::warning::${warning}`)
    console.log(summary)
  } else throw new Error('Use: e2e-shard.mjs run i/n | report <results.json> | timings <folder>')
}
