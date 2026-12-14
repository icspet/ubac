#!/usr/bin/env node
// Flags typical AI writing in our own text: UI copy, docs, specs, agent and skill files.
// Usage: node scripts/check-writing.mjs            (checks tracked files)
//        node scripts/check-writing.mjs --stdin    (checks text piped in, e.g. a PR body)
// Rules and reasons: .claude/skills/ubac-writing/SKILL.md
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const INCLUDE =
  /^(apps\/web\/src\/.*\.(tsx?|css)|apps\/web\/index\.html|docs\/.*\.md|specs\/.*\.md|[^/]+\.md|\.claude\/agents\/.*\.md|\.claude\/skills\/(ubac-|next-task|review-pr|backlog-sync).*\.md|\.github\/.*\.(md|yml))$/
const SKIP = /^(docs\/brand\/logo\/|\.claude\/skills\/ubac-writing\/)/

const rules = [
  // A middle dot used as a separator (" · "). "l·l" and products like "R·256" are fine.
  {
    id: 'middle-dot',
    re: /\s·|·\s/g,
    why: 'separador amb punt volat; fes servir una coma, dos punts o una frase',
  },
  { id: 'em-dash', re: /—/g, why: 'guió llarg; fes servir una coma, dos punts o un punt' },
  {
    id: 'ai-phrase',
    re: /\b(delve|delving|seamless(ly)?|leverag(e|es|ing)|robust|cutting-edge|game[- ]changer|tapestry|testament to|elevate[sd]?|unlock(s|ing)?|empower(s|ing)?|supercharge|in today's|it's worth noting|whether you're|look no further|navigate the complexities|ever-evolving|in conclusion)\b/gi,
    why: 'frase típica de text generat; digues el fet concret',
  },
  {
    id: 'ai-phrase-ca',
    re: /\b(endinsa't|endinsar-nos|sense precedents|a l'era de|cal destacar que|val la pena destacar|no només .{1,40} sinó també|en definitiva|en un món on|experiència única|èpic|èpica)\b/gi,
    why: 'frase típica de text generat; digues el fet concret',
  },
  { id: 'emoji', re: /\p{Emoji_Presentation}/gu, why: 'emoji; la veu de la marca no en fa servir' },
]

// UI copy only: never promise safety (constitution I) and no shouting.
const uiRules = [
  {
    id: 'safety',
    re: /\b(segur[ae]?s?|sense risc|safe)\b/gi,
    why: 'promet seguretat (constitució I)',
  },
  { id: 'ups', re: /\bUps\b|!\s*['"<]/g, why: 'exclamacions o «Ups»; to calmat' },
]

// Lines that must stay as they are (PR attribution, generated footer).
const EXEMPT_LINE = /^(_Requested by |🤖 Generated with |<!-- claude-projects-attribution)/

function check(name, text, isUi) {
  const found = []
  text.split('\n').forEach((line, i) => {
    if (EXEMPT_LINE.test(line.trim())) return
    for (const rule of isUi ? [...rules, ...uiRules] : rules) {
      for (const m of line.matchAll(rule.re)) {
        found.push(`${name}:${i + 1}:${m.index + 1}  ${rule.id}  «${m[0]}»  ${rule.why}`)
      }
    }
  })
  return found
}

let problems = []
if (process.argv.includes('--stdin')) {
  problems = check('stdin', readFileSync(0, 'utf8'), false)
} else {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
    .split('\n')
    .filter((f) => INCLUDE.test(f) && !SKIP.test(f))
  for (const f of files) {
    problems.push(
      ...check(f, readFileSync(f, 'utf8'), /^apps\/web\/(src\/.*\.tsx|index\.html)$/.test(f)),
    )
  }
}

if (problems.length) {
  console.log(problems.join('\n'))
  console.log(`\n${problems.length} problem(s). Rules: .claude/skills/ubac-writing/SKILL.md`)
  process.exit(1)
}
console.log('writing: ok')
