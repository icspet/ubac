#!/usr/bin/env node
// Claude Code PostToolUse hook: formats the file Claude just edited.
// TS/JS/JSON/CSS go through Biome, Python through Ruff (via uvx).
// Runs outside the model, so it costs no Claude usage.
import { execFileSync } from 'node:child_process'

let input = ''
process.stdin.on('data', (chunk) => {
  input += chunk
})
process.stdin.on('end', () => {
  try {
    const file = JSON.parse(input)?.tool_input?.file_path
    if (!file) return
    if (/\.(ts|tsx|js|mjs|json|css)$/.test(file)) {
      execFileSync(
        'pnpm',
        ['exec', 'biome', 'check', '--write', '--no-errors-on-unmatched', file],
        {
          stdio: 'ignore',
        },
      )
    } else if (/\.py$/.test(file)) {
      execFileSync('uvx', ['ruff', 'check', '--fix', '--quiet', file], { stdio: 'ignore' })
      execFileSync('uvx', ['ruff', 'format', '--quiet', file], { stdio: 'ignore' })
    }
  } catch {
    // Formatting must never block an edit; CI will catch anything left.
  }
})
