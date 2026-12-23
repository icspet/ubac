#!/usr/bin/env node
// A value with a name is used by its name, and screen sizes come from one list (card #260).
import { readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SRC = new URL('../apps/web/src/', import.meta.url)
const TOKENS = new URL('../packages/design-tokens/tokens.css', import.meta.url)
const BREAKPOINTS = 'styles/breakpoints.css'
const MEDIA_TS = 'media.ts'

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
  [/(transition|animation)/, /\b(160|0\.16)m?s\b/, '--ubac-time-menu'],
  [/(transition|animation)/, /\b180ms\b/, '--ubac-time-state'],
  [/(transition|animation)/, /\b220ms\b/, '--ubac-time-panel'],
  [/./, /scale 100ms ease-out/, '--ubac-press'],
  [/./, /(?<![\w-])scale: 0\.97/, '--ubac-press-scale'],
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

/** `name -> query` of every `@custom-media` rule. */
const customMedia = (breakpoints) =>
  new Map([...breakpoints.matchAll(/@custom-media (--[\w-]+) ([^;]+);/g)].map((m) => [m[1], m[2]]))

export function queryProblems(source, breakpoints) {
  const names = customMedia(breakpoints)
  const problems = []
  for (const [, query] of source.matchAll(/@media ([^{]+)\{/g)) {
    for (const part of query.trim().split(/\s+and\s+|\s*,\s*/)) {
      if (part.startsWith('(prefers-')) continue
      const name = /^\((--[\w-]+)\)$/.exec(part)?.[1]
      if (!name || !names.has(name)) {
        problems.push(`@media ${part}: use a name from ${BREAKPOINTS}`)
      }
    }
  }
  return problems
}

const SIZE = /\((?:min|max)-(?:width|height): \d+px\)/g

/** In TypeScript the sizes live in `media.ts`, and each is one the styles know too. */
export function scriptProblems(name, source, breakpoints) {
  const sizes = source.match(SIZE) ?? []
  if (name !== MEDIA_TS) {
    return sizes.map((size) => `${size}: import the query from ${MEDIA_TS}`)
  }
  const known = new Set([...customMedia(breakpoints).values()].join(' ').match(SIZE))
  return sizes.filter((s) => !known.has(s)).map((s) => `${s}: not in ${BREAKPOINTS}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const tokens = readFileSync(TOKENS, 'utf8')
  const breakpoints = readFileSync(new URL(BREAKPOINTS, SRC), 'utf8')
  let failed = false
  for (const file of readdirSync(SRC, { recursive: true })) {
    const name = file.replaceAll('\\', '/')
    if (!/\.(css|tsx?)$/.test(name) || /\.test\.ts$/.test(name) || name === BREAKPOINTS) continue
    const source = readFileSync(new URL(name, SRC), 'utf8')
    const problems = name.endsWith('.css')
      ? [...valueProblems(source, tokens), ...queryProblems(source, breakpoints)]
      : scriptProblems(name, source, breakpoints)
    for (const problem of problems) {
      console.error(`apps/web/src/${name}: ${problem}`)
      failed = true
    }
  }
  if (failed) process.exit(1)
  console.log('styles: ok')
}
