#!/usr/bin/env node
// A value with a name is used by its name, and screen sizes come from one list (card #260).
import { readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SRC = new URL('../apps/web/src/', import.meta.url)
const TOKENS = new URL('../packages/design-tokens/tokens.css', import.meta.url)
const BREAKPOINTS = 'styles/breakpoints.css'
const MEDIA_TS = 'media.ts'
const BASE = 'styles/base.css'

/** Spacing and line breaks are not part of a value. */
const flat = (text) => text.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')')

/** Plain numbers that stand for something else elsewhere: only where they mean the named thing. */
const BY_PROPERTY = [
  [/env\(safe-area-inset-\w+\)\)/, /max\((16|24)px, env\(/, '--ubac-edge-*'],
  [/./, /border-radius: 16px/, '--ubac-radius-panel'],
  [/./, /border-radius: 999px/, '--ubac-radius-full'],
  [/./, /border-radius: 12px/, '--ubac-radius-chip'],
  [/./, /(width|height): 48px/, '--ubac-touch'],
  [/./, /(?<![\w-])width: (min\()?360px/, '--ubac-panel-width'],
  [/(transition|animation)/, /(?<![\d.])(160ms|0?\.16s)\b/, '--ubac-time-menu'],
  [/(transition|animation)/, /(?<![\d.])(180ms|0?\.18s)\b/, '--ubac-time-state'],
  [/(transition|animation)/, /(?<![\d.])(220ms|0?\.22s)\b/, '--ubac-time-panel'],
  [/./, /scale (100ms|0?\.1s) ease-out/, '--ubac-press'],
  [/./, /(?<![\w-])scale: 0\.97/, '--ubac-press-scale'],
  [/./, /outline-offset: 2px/, '--ubac-focus-offset'],
  [/./, /edge-top\) \+ var\(--ubac-touch\) \+ 8px/, '--ubac-under-top'],
  [/./, /edge-top\) \+ 2 \* var\(--ubac-touch\) \+ 16px/, '--ubac-under-compass'],
]

/** Every `--ubac-*` token whose value is long enough to mean only itself. */
export function namedValues(tokens) {
  return [...flat(tokens).matchAll(/(--ubac-[\w-]+): ([^;]+);/g)]
    .filter(([, name, value]) => /\(.*\)/.test(value) && !/^(var|light-dark)\(/.test(value))
    .map(([, name, value]) => [name, value])
}

export function valueProblems(source, tokens) {
  const problems = []
  const code = flat(source.replace(/\/\*[\s\S]*?\*\//g, ''))
  for (const [name, value] of namedValues(tokens)) {
    if (code.includes(value)) problems.push(`write var(${name}), not ${value}`)
  }
  for (const [where, pattern, name] of BY_PROPERTY) {
    for (const declaration of code.split(/[;{}]/)) {
      if (where.test(declaration) && pattern.test(declaration)) {
        problems.push(`write var(${name}), not "${declaration.trim()}"`)
      }
    }
  }
  return problems
}

/** The declarations of each block that clips to nothing, hidden from the eye only. Not keyframes. */
const hiddenBlocks = (css) =>
  [
    ...flat(css.replace(/\/\*[\s\S]*?\*\//g, '')).matchAll(
      /(?<!\b(?:from|to) |% )\{([^{}]*clip-path: inset\(50%\)[^{}]*)\}/g,
    ),
  ].map(([, body]) => body.trim())

/** CSS cannot share one rule across media queries, so the copies must match base.css. */
export function hiddenProblems(source, base) {
  const [wanted] = hiddenBlocks(base)
  return hiddenBlocks(source)
    .filter((block) => block !== wanted)
    .map((block) => `not the same as .visually-hidden: "${block}"`)
}

/** `name -> query` of every `@custom-media` rule. */
const customMedia = (breakpoints) =>
  new Map(
    [...breakpoints.matchAll(/@custom-media (--[\w-]+) ([^;]+);/g)].map((m) => [m[1], flat(m[2])]),
  )

/** Hover, pointer, colours and motion are free: only sizes and names are checked. */
export function queryProblems(source, breakpoints) {
  const names = customMedia(breakpoints)
  const problems = []
  for (const [, query] of source.matchAll(/@media([^{]+)\{/g)) {
    for (const [term] of query.matchAll(/\([^()]*\)/g)) {
      const name = /^\(\s*(--[\w-]+)\s*\)$/.exec(term)?.[1]
      if (name ? !names.has(name) : /\b(width|height)\b/.test(term)) {
        problems.push(`@media ${term}: use a name from ${BREAKPOINTS}`)
      }
    }
  }
  return problems
}

/** A width or height condition: `(max-width:720px)` or a range such as `(width <= 720px)`. */
const SIZE =
  /\(\s*(?:(?:min-|max-)?(?:width|height)\s*(?::|[<>]=?)\s*\d+(?:px|r?em)|\d+(?:px|r?em)\s*[<>]=?\s*(?:width|height)\b[^()]*)\s*\)/g

/** A query with the names it uses written out. */
const expand = (query, names) =>
  query.replace(/\((--[\w-]+)\)/g, (term, name) =>
    names.has(name) ? expand(names.get(name), names) : term,
  )

/** In TypeScript the sizes live in `media.ts`, and each query there is the styles' one. */
export function scriptProblems(name, source, breakpoints) {
  const sizes = source.match(SIZE) ?? []
  if (name !== MEDIA_TS) {
    return sizes.map((size) => `${size}: import the query from ${MEDIA_TS}`)
  }
  const names = customMedia(breakpoints)
  const problems = []
  let inQueries = 0
  for (const [, constant, query] of source.matchAll(/export const (\w+) =\s*'([^']*)'/g)) {
    // What is not about width or height has no twin in the styles.
    if (!/\b(width|height)\b/.test(query)) continue
    inQueries += query.match(SIZE)?.length ?? 0
    const twin = `--${constant.toLowerCase().replaceAll('_', '-')}`
    const wanted = names.has(twin) ? expand(names.get(twin), names) : undefined
    if (flat(query) !== wanted) {
      problems.push(`${constant}: not the same query as ${twin} in ${BREAKPOINTS}`)
    }
  }
  if (inQueries < sizes.length) problems.push('every size belongs to an exported query')
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const tokens = readFileSync(TOKENS, 'utf8')
  const breakpoints = readFileSync(new URL(BREAKPOINTS, SRC), 'utf8')
  const base = readFileSync(new URL(BASE, SRC), 'utf8')
  let failed = false
  for (const file of readdirSync(SRC, { recursive: true })) {
    const name = file.replaceAll('\\', '/')
    if (!/\.(css|tsx?)$/.test(name) || /\.test\.ts$/.test(name) || name === BREAKPOINTS) continue
    const source = readFileSync(new URL(name, SRC), 'utf8')
    const problems = name.endsWith('.css')
      ? [
          ...valueProblems(source, tokens),
          ...queryProblems(source, breakpoints),
          ...hiddenProblems(source, base),
        ]
      : scriptProblems(name, source, breakpoints)
    for (const problem of problems) {
      console.error(`apps/web/src/${name}: ${problem}`)
      failed = true
    }
  }
  if (failed) process.exit(1)
  console.log('styles: ok')
}
