import { useEffect, useRef } from 'react'

export function listenForEscape(
  target: EventTarget,
  onEscape: (event: KeyboardEvent) => void,
): () => void {
  const onKey = (event: Event) => {
    if ((event as KeyboardEvent).key === 'Escape') onEscape(event as KeyboardEvent)
  }
  target.addEventListener('keydown', onKey)
  return () => target.removeEventListener('keydown', onKey)
}

/**
 * Calls `onEscape` for each Escape while `active`. Stopping the event, or leaving one that is
 * already taken, is the caller's to do. A key reaches the `document` before the `window`, and on
 * the same target the listener that became active first: a new `onEscape` keeps its place.
 */
export function useEscape(
  active: boolean,
  onEscape: (event: KeyboardEvent) => void,
  target: 'document' | 'window' = 'document',
): void {
  const latest = useRef(onEscape)
  latest.current = onEscape
  useEffect(() => {
    if (!active) return
    return listenForEscape(target === 'window' ? window : document, (event) =>
      latest.current(event),
    )
  }, [active, target])
}
