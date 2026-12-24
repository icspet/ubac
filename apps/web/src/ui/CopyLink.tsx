import { shareLink, type TerrainFilter } from '@ubac/map-engine'
import { useEffect, useState } from 'react'
import { Icon } from './Icon'

const COPIED = 'Link copied'
/** How long the button says it has copied. */
const SAID_MS = 2500

/**
 * Copies the address of what is on screen. It is built from the filter rather than read off the
 * address bar, which may be one write behind. A refused clipboard shows the link to copy by hand.
 */
export function CopyLink({ filter }: { filter: TerrainFilter }) {
  // The filter whose link was copied: once another is set, the button no longer says it.
  const [sent, setSent] = useState<TerrainFilter | null>(null)
  const copied = sent === filter
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setSent(null), SAID_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    const link = shareLink(window.location.href, 'filter', filter)
    try {
      // `clipboard` is missing on a page served without HTTPS, which throws here too.
      await navigator.clipboard.writeText(link)
      setSent(filter)
    } catch {
      window.prompt('Copy this link', link)
    }
  }

  return (
    <>
      <button type="button" className="filter-text copy-link" onClick={copy}>
        <Icon name="link" />
        <span className="copy-link__words">
          <span style={{ visibility: copied ? 'hidden' : 'visible' }}>Copy link</span>
          <span style={{ visibility: copied ? 'visible' : 'hidden' }}>{COPIED}</span>
        </span>
      </button>
      <span className="visually-hidden" role="status">
        {copied ? COPIED : ''}
      </span>
    </>
  )
}
