import type { ColourState } from '@ubac/map-engine'

/** Always mounted, so screen readers announce the words. It takes no room of its own. */
export function LoadingColours({
  state,
  loading = 'Loading colours',
  incomplete = 'Colours incomplete',
}: LoadingProps) {
  return (
    <span className="legend__loading" aria-live="polite">
      {{ loading, incomplete, shown: '' }[state]}
    </span>
  )
}

interface LoadingProps {
  state: ColourState
  loading?: string
  incomplete?: string
}
