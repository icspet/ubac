import { closeSync, openSync, rmSync, writeSync } from 'node:fs'
import { join } from 'node:path'

export const LOCK_FILE = 'build.lock'

/**
 * One build at a time per data folder: two would lose manifest updates and could wipe each
 * other's cache. Creates `build.lock` (fails if it exists) and returns the function that removes
 * it. A crashed build leaves the file behind; the message says to remove it by hand.
 */
export function acquireLock(dir: string): () => void {
  const path = join(dir, LOCK_FILE)
  let fd: number
  try {
    fd = openSync(path, 'wx')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `Another slope build holds the lock ${path}. Wait for it, or delete the file if no build is running.`,
      )
    }
    throw error
  }
  writeSync(fd, `${process.pid}\n`)
  closeSync(fd)
  return () => rmSync(path, { force: true })
}
