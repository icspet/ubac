import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const here = new URL('.', import.meta.url)
const source = (file: string) => readFileSync(new URL(file, here), 'utf8')
const importsOf = (file: string) =>
  [...source(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1] as string)

/** Local modules `file` pulls in, followed transitively, with the bare packages each uses. */
function reach(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const visit = (file: string) => {
    if (files.has(file)) return
    files.add(file)
    for (const spec of importsOf(file)) {
      if (spec.startsWith('.')) {
        const target = spec.replace(/^\.\//, '')
        visit(target.endsWith('.ts') ? target : `${target}.ts`)
        if (spec.startsWith('..')) packages.add(spec)
      } else packages.add(spec)
    }
  }
  visit(entry)
  return { files, packages }
}

describe('@ubac/map-engine/slope entry point', () => {
  const { files, packages } = reach('index.ts')

  it('reaches no module outside the slope folder, so never ../sources', () => {
    expect([...packages].filter((p) => p.startsWith('..'))).toEqual([])
  })

  it('imports no MapLibre, PMTiles or browser-only module', () => {
    expect([...packages].sort()).toEqual(['@ubac/design-tokens'])
    for (const file of files)
      expect(file, file).not.toMatch(/protocol|browser-image|worker|pool|dem-source/)
  })

  it('is not empty', () => {
    expect(files.size).toBeGreaterThan(3)
    expect(readdirSync(here).includes('index.ts')).toBe(true)
  })
})
