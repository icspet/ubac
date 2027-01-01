/** The wait before the first try, which doubles with each one that fails, up to the last. */
export const RETRY_FIRST_MS = 4000
export const RETRY_LAST_MS = 60_000

/**
 * When to ask again for what could not be read: at once when the browser says that the connection
 * is back, and else after a while, because a phone with poor coverage says nothing.
 */
export function askAgain(ask: () => void) {
  let wait = RETRY_FIRST_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  let tried = 0
  let stopped = false

  const run = () => {
    clearTimeout(timer)
    timer = undefined
    tried = Date.now()
    ask()
  }
  const later = () => {
    if (timer || stopped) return
    // Nothing failed for a whole wait after the last try: this is another cut.
    if (Date.now() - tried > wait) wait = RETRY_FIRST_MS
    timer = setTimeout(run, wait)
    wait = Math.min(2 * wait, RETRY_LAST_MS)
  }
  const back = () => {
    wait = RETRY_FIRST_MS
    run()
  }
  window.addEventListener('online', back)
  return {
    /** Something failed: asks after the wait. */
    later,
    /** The same, of a read that took long to fail: the wait is from now, not from its start. */
    laterFromNow() {
      tried = Date.now()
      later()
    },
    stop() {
      stopped = true
      window.removeEventListener('online', back)
      clearTimeout(timer)
    },
  }
}
