import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { hiddenProblems, queryProblems, scriptProblems, valueProblems } from './check-styles.mjs'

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
    'a { transition: color .18s; }',
    'a { animation: in 0.22s; }',
    'a { transition: scale .1s ease-out; }',
    'a { outline-offset: 2px; }',
    'a { font: 700 15px / 1 var(--ubac-font-sans); }',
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

test('a media query takes its sizes and names from the list', () => {
  for (const query of [
    '(--phone)',
    'screen and (--phone)',
    '(--phone) or (--phone)',
    '(--phone), (prefers-reduced-motion: reduce)',
    '(hover: hover) and (pointer: fine)',
    '(forced-colors: active)',
  ]) {
    assert.deepEqual(queryProblems(`@media ${query} {}`, breakpoints), [], query)
  }
  for (const query of [
    '(max-width: 720px)',
    '(min-height:501px)',
    '(width <= 720px)',
    '(400px < width)',
    'screen and (--tablet)',
  ]) {
    assert.equal(queryProblems(`@media ${query} {}`, breakpoints).length, 1, query)
  }
})

test('TypeScript sizes live in media.ts', () => {
  for (const query of ['(max-width: 720px)', '(max-width:720px)', '(width <= 720px)']) {
    assert.equal(scriptProblems('ui/A.tsx', `'${query}'`, breakpoints).length, 1, query)
  }
  for (const code of ["'(hover: hover)'", 'f(width: number, max: number)', '(height = 24)']) {
    assert.deepEqual(scriptProblems('ui/A.tsx', code, breakpoints), [], code)
  }
})

test('media.ts has the same queries as the styles, whole', () => {
  const list = `${breakpoints}
    @custom-media --low (max-height: 500px);
    @custom-media --phone-low (--phone) and (--low);`
  const check = (query, css = list) =>
    scriptProblems('media.ts', `export const PHONE_LOW = '${query}'`, css).length
  const same = '(max-width: 720px) and (max-height: 500px)'
  assert.equal(check(same), 0)
  assert.equal(check('(max-width: 720px)'), 1)
  assert.equal(check(same, list.replace('500px', '520px')), 1)
  assert.equal(check(same, list.replace('--phone-low', '--other')), 1)
  assert.equal(scriptProblems('media.ts', "const a = '(max-width: 720px)'", list).length, 1)
})

test('media.ts may ask for what is not a size', () => {
  const code = "export const MOTION = '(prefers-reduced-motion: reduce)'"
  assert.deepEqual(scriptProblems('media.ts', code, breakpoints), [])
})

test('a block that hides from the eye only is the same as .visually-hidden', () => {
  const base = '.visually-hidden { position: absolute; width: 1px; clip-path: inset(50%); }'
  const copy = (body) => hiddenProblems(`@media (--phone) { .a { ${body} } }`, base).length
  assert.equal(copy('position: absolute; width: 1px; clip-path: inset(50%);'), 0)
  assert.equal(copy('position: absolute; clip-path: inset(50%);'), 1)
  assert.equal(hiddenProblems('.a { position: absolute; }', base).length, 0)
  const frames = '@keyframes wipe { from { clip-path: inset(0); } to { clip-path: inset(50%); } }'
  assert.deepEqual(hiddenProblems(frames, base), [])
})

test('TypeScript and CSS have the same easing', async () => {
  const { motion } = await import('../packages/design-tokens/src/index.ts')
  assert.ok(tokens.includes(`--ubac-ease: ${motion.ease};`))
})
