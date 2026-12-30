/**
 * Whether an event is of a pointer that can rest over something. Not from `pointerType` alone:
 * Safari on a phone can give a tap the type of a mouse, and what a tap opened then never closed.
 */
export function canHover(event: Event): boolean {
  return (event as PointerEvent).pointerType === 'mouse' && hasHover()
}

/**
 * Whether a pointer rests over an element. Not from `:hover` alone: on a phone it stays where the
 * last tap was, also on what opens there later.
 */
export const isHovered = (element: Element): boolean => hasHover() && element.matches(':hover')

const hasHover = () => window.matchMedia('(hover: hover)').matches
