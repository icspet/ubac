#!/usr/bin/env node
// Claude Code Stop hook: Claude cannot finish while `pnpm check` fails.
// Exit 0 lets Claude stop. Exit 2 sends it back with the failure on stderr.
// Runs in cloud sessions, or anywhere when called with --always (the creator agent does).
// After three failures in a row it lets Claude stop, so an impossible check cannot loop
// forever; CI still runs the same check before merge.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const MAX_TRIES = 3

const always = process.argv.includes('--always')
if (!always && process.env.CLAUDE_CODE_REMOTE !== 'true') process.exit(0)

let input = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}')
} catch {}

const key = `${input.session_id ?? 'none'}-${input.agent_id ?? 'main'}`.replace(/[^\w-]/g, '')
const counter = join(tmpdir(), `ubac-stop-${key}`)
const tries = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) || 0 : 0

const run = spawnSync('pnpm check', {
  cwd: input.cwd || process.cwd(),
  shell: true,
  encoding: 'utf8',
  timeout: 8 * 60 * 1000,
})

if (run.status === 0) {
  rmSync(counter, { force: true })
  console.log('pnpm check passed')
  process.exit(0)
}

if (tries + 1 >= MAX_TRIES) {
  rmSync(counter, { force: true })
  console.log(`pnpm check still fails after ${MAX_TRIES} tries; stopping. Say so in your report.`)
  process.exit(0)
}

writeFileSync(counter, String(tries + 1))
const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim().split('\n').slice(-60).join('\n')
const reason = run.error ? `could not run: ${run.error.message}` : `exit ${run.status}`
console.error(
  `pnpm check failed (${reason}), try ${tries + 1} of ${MAX_TRIES}. Fix it before stopping, ` +
    `or stop and report if the failure is outside this task.\n\n${output}`,
)
process.exit(2)
