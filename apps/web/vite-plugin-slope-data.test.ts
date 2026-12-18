import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { archivePath, parseRange } from './vite-plugin-slope-data'

describe('parseRange', () => {
  const size = 1000

  it('reads a closed range', () => {
    expect(parseRange('bytes=10-19', size)).toEqual({ start: 10, end: 19 })
  })

  it('reads an open range to the end of the file', () => {
    expect(parseRange('bytes=990-', size)).toEqual({ start: 990, end: 999 })
  })

  it('reads a suffix range', () => {
    expect(parseRange('bytes=-100', size)).toEqual({ start: 900, end: 999 })
    expect(parseRange('bytes=-5000', size)).toEqual({ start: 0, end: 999 })
  })

  it('clamps an end past the file, as the pmtiles client asks for 16 KB first', () => {
    expect(parseRange('bytes=0-16383', size)).toEqual({ start: 0, end: 999 })
  })

  it('allows spaces around the numbers', () => {
    expect(parseRange('bytes= 10 - 19 ', size)).toEqual({ start: 10, end: 19 })
  })

  it('says unsatisfiable when the start is past the file', () => {
    expect(parseRange('bytes=1000-', size)).toBe('unsatisfiable')
    expect(parseRange('bytes=5000-6000', size)).toBe('unsatisfiable')
    expect(parseRange('bytes=-0', size)).toBe('unsatisfiable')
    expect(parseRange('bytes=0-', 0)).toBe('unsatisfiable')
  })

  it('ignores a missing, malformed or multi-part header (the whole file is sent)', () => {
    expect(parseRange(undefined, size)).toBeNull()
    expect(parseRange('', size)).toBeNull()
    expect(parseRange('items=0-10', size)).toBeNull()
    expect(parseRange('bytes=abc', size)).toBeNull()
    expect(parseRange('bytes=-', size)).toBeNull()
    expect(parseRange('bytes=20-10', size)).toBeNull()
    expect(parseRange('bytes=1.5-2', size)).toBeNull()
    expect(parseRange('bytes=0-1,5-6', size)).toBeNull()
  })
})

describe('archivePath', () => {
  const dir = resolve('slope-dir')

  it('maps an archive name to a file in the folder', () => {
    expect(archivePath(dir, '/slope-data/slope-6-32-23.pmtiles')).toBe(
      join(dir, 'slope-6-32-23.pmtiles'),
    )
    expect(archivePath(dir, '/slope-data/slope-6-32-23.pmtiles?v=1')).toBe(
      join(dir, 'slope-6-32-23.pmtiles'),
    )
  })

  it('refuses anything that is not a .pmtiles file directly in the folder', () => {
    for (const url of [
      '/slope-data/',
      '/slope-data/manifest.json',
      '/slope-data/cache/6-32-23.pmtiles',
      '/slope-data/../package.json',
      '/slope-data/..%2f..%2fpackage.pmtiles',
      '/slope-data/..%5cpackage.pmtiles',
      '/slope-data/%2e%2e/x.pmtiles',
      '/slope-data/.hidden.pmtiles',
      '/slope-data/a.pmtiles:stream',
      '/slope-data/%E0%A4%A.pmtiles',
      '/slope-data/C:%5Cx.pmtiles',
      '/slope-data/x.pmtiles%00',
      '/slope-data/%00x.pmtiles',
      '/slope-data/%5c%5chost%5cshare%5cx.pmtiles',
    ]) {
      expect(archivePath(dir, url), url).toBeNull()
    }
  })
})
