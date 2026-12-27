import { glacierReader } from '@ubac/map-engine'
import { useEffect, useState } from 'react'

const read = glacierReader({ baseUrl: import.meta.env.VITE_BASEMAP_BASE_URL })

type Point = { lng: number; lat: number }

/** Whether the pinned point is on a glacier. False while it is read, and when it cannot be. */
export function useOnGlacier(point: Point | null): boolean {
  const [found, setFound] = useState<Point | null>(null)
  useEffect(() => {
    if (!point) return
    const abort = new AbortController()
    read(point, abort.signal).then(
      (on) => {
        if (on && !abort.signal.aborted) setFound(point)
      },
      (error) => {
        if (!abort.signal.aborted) console.error(error)
      },
    )
    return () => abort.abort()
  }, [point])
  // By identity, so that the warning of the point before never shows on the next one.
  return point !== null && found === point
}
