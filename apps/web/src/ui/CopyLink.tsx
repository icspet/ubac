import { type LinkedPoint, shareLink, type TerrainFilter } from '@ubac/map-engine'
import { useMemo } from 'react'
import { CopyButton } from './CopyButton'

const COPIED = 'Link copied'

/**
 * Copies the address of what is on screen. It is built from the filter and the point rather than
 * read off the address bar, which may be one write behind.
 */
export function CopyLink({
  filter,
  point,
}: {
  filter: TerrainFilter
  point: () => LinkedPoint | null
}) {
  // A link already copied is not the link once another filter or point is set.
  const about = useMemo(() => ({ filter, point }), [filter, point])
  return (
    <CopyButton
      className="filter-text copy-link"
      icon="link"
      label="Copy link"
      done={COPIED}
      said={COPIED}
      ask="Copy this link"
      about={about}
      text={() => shareLink(window.location.href, 'filter', filter, point())}
    />
  )
}
