/** Small memories: how many answers are kept, and for how long. */

/** The value of a key, which becomes the last used. */
export function recall<K, V>(kept: Map<K, V>, key: K): V | undefined {
  const value = kept.get(key)
  if (value === undefined) return undefined
  kept.delete(key)
  kept.set(key, value)
  return value
}

/** Keeps a value, and drops the one unused for longest when there are more than `most`. */
export function remember<K, V>(kept: Map<K, V>, key: K, value: V, most: number): void {
  kept.delete(key)
  kept.set(key, value)
  for (const oldest of kept.keys()) {
    if (kept.size <= most) return
    kept.delete(oldest)
  }
}

/** Takes a value out, unless another has been kept for its key since. */
export function forget<K, V>(kept: Map<K, V>, key: K, value: V): void {
  if (kept.get(key) === value) kept.delete(key)
}

/** One answer for everyone who asks within `keepMs`, also while it is on its way. */
export function sharedFor<T>(keepMs: number, ask: () => Promise<T>): () => Promise<T> {
  let held: { at: number; answer: Promise<T> } | undefined
  return () => {
    if (held && Date.now() - held.at < keepMs) return held.answer
    const mine = { at: Date.now(), answer: ask() }
    held = mine
    // A failure is not kept.
    mine.answer.catch(() => {
      if (held === mine) held = undefined
    })
    return mine.answer
  }
}

/**
 * One run for all who ask for a key while it is on its way. It is let go when it ends, so that
 * what failed can be tried again.
 */
export function sharedWhileRunning<K>() {
  const running = new Map<K, Promise<void>>()
  return (key: K, run: () => Promise<void>): Promise<void> => {
    let mine = running.get(key)
    if (!mine) {
      mine = run().finally(() => running.delete(key))
      running.set(key, mine)
    }
    return mine
  }
}
