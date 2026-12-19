import { describe, expect, it } from 'vitest'
import { type AtomicFs, writeFileAtomic } from './atomic'

const errno = (code: string) => Object.assign(new Error(`${code}: rename failed`), { code })

/** An in-memory fs whose rename fails with the given codes, one per call, then succeeds. */
function fakeFs(renameFailures: string[]) {
  const files = new Set<string>()
  const waits: number[] = []
  let renames = 0
  const fs: AtomicFs = {
    writeFileSync: (path) => void files.add(String(path)),
    renameSync: (from, to) => {
      renames++
      const code = renameFailures.shift()
      if (code) throw errno(code)
      files.delete(String(from))
      files.add(String(to))
    },
    rmSync: (path) => void files.delete(String(path)),
    sleep: (ms) => void waits.push(ms),
  }
  return { fs, files, waits, renames: () => renames }
}

describe('writeFileAtomic', () => {
  it('writes the file and leaves no .tmp', () => {
    const { fs, files } = fakeFs([])
    writeFileAtomic('a.pmtiles', 'x', fs)
    expect([...files]).toEqual(['a.pmtiles'])
  })

  it('uses a different temp file for each write, so two writers never collide', () => {
    const temps: string[] = []
    const { fs } = fakeFs([])
    const spying: AtomicFs = { ...fs, writeFileSync: (path) => void temps.push(path) }
    writeFileAtomic('a.pmtiles', 'x', spying)
    writeFileAtomic('a.pmtiles', 'x', spying)
    expect(temps[0]).not.toBe(temps[1])
    for (const t of temps) expect(t).toMatch(/^a\.pmtiles\.\d+\.[0-9a-f]+\.tmp$/)
  })

  it('retries after two EPERM and then succeeds, waiting longer each time', () => {
    const { fs, files, waits, renames } = fakeFs(['EPERM', 'EBUSY'])
    writeFileAtomic('a.pmtiles', 'x', fs)
    expect(renames()).toBe(3)
    expect([...files]).toEqual(['a.pmtiles'])
    expect(waits).toHaveLength(2)
    expect(waits[1]).toBeGreaterThan(waits[0] ?? 0)
  })

  it('gives up after 5 tries, removes the .tmp and throws the last error', () => {
    const { fs, files, renames } = fakeFs(Array(10).fill('EPERM'))
    expect(() => writeFileAtomic('a.pmtiles', 'x', fs)).toThrow(/EPERM/)
    expect(renames()).toBe(5)
    expect(files.size).toBe(0)
  })

  it('does not retry other errors', () => {
    const { fs, files, waits, renames } = fakeFs(['ENOENT'])
    expect(() => writeFileAtomic('a.pmtiles', 'x', fs)).toThrow(/ENOENT/)
    expect(renames()).toBe(1)
    expect(waits).toEqual([])
    expect(files.size).toBe(0)
  })
})
