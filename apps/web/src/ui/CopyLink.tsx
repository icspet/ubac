import { type TerrainFilter, viewAddress } from '@ubac/map-engine'
import { useEffect, useState } from 'react'

const COPIED = 'Link copied'
/** How long the button says it has copied. */
const SAID_MS = 2500

/**
 * Copies the address of what is on screen. It is built from the filter rather than read off the
 * address bar, which may be one write behind. A refused clipboard shows the link to copy by hand.
 */
export function CopyLink({ filter }: { filter: TerrainFilter }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), SAID_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    const link = viewAddress(window.location.href, 'filter', filter)
    try {
      // `clipboard` is missing on a page served without HTTPS, which throws here too.
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      window.prompt('Copy this link', link)
    }
  }

  return (
    <>
      <button type="button" className="filter-text copy-link" onClick={copy}>
        <span style={{ visibility: copied ? 'hidden' : 'visible' }}>Copy link</span>
        <span style={{ visibility: copied ? 'visible' : 'hidden' }}>{COPIED}</span>
      </button>
      <span className="visually-hidden" role="status">
        {copied ? COPIED : ''}
      </span>
    </>
  )
}
