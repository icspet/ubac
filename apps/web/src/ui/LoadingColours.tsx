import type { ColourState } from '@ubac/map-engine'
import { unstopped } from './unstopped'

/** Always mounted, so screen readers announce the words. It takes no room of its own. */
export function LoadingColours({
  state,
  loading = 'Loading colours',
  incomplete = 'Colours incomplete',
}: LoadingProps) {
  const said = { loading, incomplete, shown: '' }[state]
  return (
    <span className="legend__loading" aria-live="polite" {...unstopped(said)}>
      {said}
    </span>
  )
}

interface LoadingProps {
  state: ColourState
  loading?: string
  incomplete?: string
}
