#!/usr/bin/env node
// Claude Code PostToolUse hook: formats the file Claude just edited with Biome.
// Runs outside the model, so it costs no Claude usage.
import { execFileSync } from 'node:child_process'

let input = ''
process.stdin.on('data', (chunk) => {
  input += chunk
})
process.stdin.on('end', () => {
  try {
    const file = JSON.parse(input)?.tool_input?.file_path
    if (!file || !/\.(ts|tsx|js|mjs|json|css)$/.test(file)) return
    execFileSync('pnpm', ['exec', 'biome', 'check', '--write', '--no-errors-on-unmatched', file], {
      stdio: 'ignore',
    })
  } catch {
    // Formatting must never block an edit; CI will catch anything left.
  }
})
