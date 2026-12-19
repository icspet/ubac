import { randomBytes } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'

/** The file operations `writeFileAtomic` uses, injectable so the retry can be tested. */
export interface AtomicFs {
  writeFileSync: (path: string, data: Uint8Array | string) => void
  renameSync: (from: string, to: string) => void
  rmSync: (path: string, options: { force: true }) => void
  sleep: (ms: number) => void
}

const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

const nodeFs: AtomicFs = { writeFileSync, renameSync, rmSync, sleep: sleepSync }

/** Tries and waits (ms) of the rename: 4 waits, 50 to 400 ms, 750 ms in all. */
const RENAME_TRIES = 5
const FIRST_WAIT_MS = 50

/** On Windows a file someone has open (Vite, antivirus, indexer) cannot be replaced for a moment. */
const isLocked = (error: unknown) =>
  error instanceof Error && ['EPERM', 'EBUSY'].includes((error as { code?: string }).code ?? '')

/**
 * Writes `<path>.<pid>.<random>.tmp` (unique per write, so two writers never share it), then renames it over `path`. A failed write leaves the old file as it was
 * and no temp file behind, so a reader never sees half an archive. A rename that fails with
 * EPERM or EBUSY (Windows, file held open for a few ms) is retried with growing waits; any other
 * error, or the last try, removes the temp file and throws.
 */
export function writeFileAtomic(
  path: string,
  data: Uint8Array | string,
  fs: AtomicFs = nodeFs,
): void {
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  try {
    fs.writeFileSync(tmp, data)
    for (let attempt = 1; ; attempt++) {
      try {
        fs.renameSync(tmp, path)
        return
      } catch (error) {
        if (attempt >= RENAME_TRIES || !isLocked(error)) throw error
        fs.sleep(FIRST_WAIT_MS * 2 ** (attempt - 1))
      }
    }
  } catch (error) {
    try {
      fs.rmSync(tmp, { force: true })
    } catch {
      // The write error is the one to report.
    }
    throw error
  }
}
