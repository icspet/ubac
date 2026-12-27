import { glacierReader } from '@ubac/map-engine'
import { useEffect, useState } from 'react'

const read = glacierReader({ baseUrl: import.meta.env.VITE_BASEMAP_BASE_URL })

type Point = { lng: number; lat: number }

/** `off` while it is read too. `failed` is not knowing, which is not the same as not on one. */
export type OnGlacier = 'on' | 'off' | 'failed'

/** Whether the pinned point is on a glacier. */
export function useOnGlacier(point: Point | null): OnGlacier {
  const [known, setKnown] = useState<{ point: Point; answer: OnGlacier } | null>(null)
  useEffect(() => {
    if (!point) return
    const abort = new AbortController()
    const tell = (answer: OnGlacier) => {
      if (!abort.signal.aborted) setKnown({ point, answer })
    }
    read(point, abort.signal).then(
      (on) => tell(on ? 'on' : 'off'),
      (error) => {
        if (!abort.signal.aborted) console.error(error)
        tell('failed')
      },
    )
    return () => abort.abort()
  }, [point])
  // By identity, so that the answer of the point before never shows on the next one.
  return known && known.point === point ? known.answer : 'off'
}
