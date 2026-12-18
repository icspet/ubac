import { renameSync, rmSync, writeFileSync } from 'node:fs'

/**
 * Writes `<path>.tmp`, then renames it over `path`. A failed write leaves the old file as it was
 * and no temp file behind, so a reader never sees half an archive.
 */
export function writeFileAtomic(path: string, data: Uint8Array | string): void {
  const tmp = `${path}.tmp`
  try {
    writeFileSync(tmp, data)
    renameSync(tmp, path)
  } catch (error) {
    try {
      rmSync(tmp, { force: true })
    } catch {
      // The write error is the one to report.
    }
    throw error
  }
}
