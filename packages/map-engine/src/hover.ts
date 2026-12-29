/**
 * Whether an event is of a pointer that can rest over something. Not from `pointerType` alone:
 * Safari on a phone can give a tap the type of a mouse, and what a tap opened then never closed.
 */
export function canHover(event: Event): boolean {
  return (
    (event as PointerEvent).pointerType === 'mouse' && window.matchMedia('(hover: hover)').matches
  )
}
