/** A minute: how old an answer can get beyond its limit on a page that stays on screen. */
const CHECK_MS = 60_000

/**
 * Runs `check` every minute and as soon as the page is looked at again, and never while it is
 * hidden. A timer alone can sleep with the device. Returns what stops it.
 */
export function whileVisible(check: () => void): () => void {
  const run = () => {
    if (document.visibilityState === 'visible') check()
  }
  const timer = window.setInterval(run, CHECK_MS)
  document.addEventListener('visibilitychange', run)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', run)
  }
}
