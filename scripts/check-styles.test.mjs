import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { queryProblems, scriptProblems, valueProblems } from './check-styles.mjs'

const tokens = readFileSync(
  new URL('../packages/design-tokens/tokens.css', import.meta.url),
  'utf8',
)
const breakpoints = '@custom-media --phone (max-width: 720px);'

test('a named value written by hand is found, however it is laid out', () => {
  for (const css of [
    'a { right: max(16px, env(safe-area-inset-right)); }',
    'a { animation: in 200ms cubic-bezier(0.2, 0.8, 0.2, 1); }',
    'a { box-shadow:\n    0 12px 32px -12px rgb(0 0 0 / 0.6); }',
    'a { border-radius: 16px; }',
    'a { transition: color 180ms; }',
    'a { top: calc(var(--ubac-edge-top) + var(--ubac-touch) + 8px); }',
  ]) {
    assert.notDeepEqual(valueProblems(css, tokens), [], css)
  }
})

test('the names, and equal numbers that mean something else, pass', () => {
  const css = `a {
    right: var(--ubac-edge-right);
    border-radius: var(--ubac-radius-panel);
    padding: 16px;
    margin-top: 48px;
    max-width: 360px;
    animation: readout-in 200ms var(--ubac-ease);
  }`
  assert.deepEqual(valueProblems(css, tokens), [])
})

test('a media query uses the listed names only', () => {
  const ok = '@media (--phone) and (--phone) {} @media (prefers-reduced-motion: reduce) {}'
  assert.deepEqual(queryProblems(ok, breakpoints), [])
  assert.equal(queryProblems('@media (max-width: 720px) {}', breakpoints).length, 1)
  assert.equal(queryProblems('@media (--tablet) {}', breakpoints).length, 1)
})

test('TypeScript sizes live in media.ts and are known to the styles', () => {
  const phone = "'(max-width: 720px)'"
  assert.equal(scriptProblems('ui/A.tsx', phone, breakpoints).length, 1)
  assert.deepEqual(scriptProblems('media.ts', phone, breakpoints), [])
  assert.equal(scriptProblems('media.ts', "'(max-width: 700px)'", breakpoints).length, 1)
})

test('TypeScript and CSS have the same easing', async () => {
  const { motion } = await import('../packages/design-tokens/src/index.ts')
  assert.ok(tokens.includes(`--ubac-ease: ${motion.ease};`))
})
