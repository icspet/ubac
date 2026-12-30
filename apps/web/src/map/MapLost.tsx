import { type ContextMap, watchContext } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

/**
 * Over the whole app while the browser has taken the map's graphics away, or when it never gave
 * them (`cannotDraw`). Modal from the first moment, because every control asks something of a map
 * that cannot answer. A lost map is seen only when it lasts (MapLost.css).
 */
export function MapLost({ map, cannotDraw }: { map: MapLibreMap | null; cannotDraw: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const lost = useRef(false)

  useEffect(() => {
    if (!map) return
    const stop = watchContext(map as unknown as ContextMap, {
      onLost: () => {
        lost.current = true
        if (!dialog.current?.open) dialog.current?.showModal()
      },
      onBack: () => {
        lost.current = false
        dialog.current?.close()
      },
    })
    return () => {
      stop()
      lost.current = false
      dialog.current?.close()
    }
  }, [map])

  useEffect(() => {
    if (!cannotDraw) return
    lost.current = true
    dialog.current?.showModal()
  }, [cannotDraw])

  return (
    <dialog
      ref={dialog}
      className="map-lost surface"
      data-lost={cannotDraw ? undefined : ''}
      aria-labelledby="map-lost-title"
      onCancel={(event) => event.preventDefault()}
      // A second Escape closes it all the same.
      onClose={() => {
        if (lost.current) dialog.current?.showModal()
      }}
    >
      <h2 id="map-lost-title">
        {cannotDraw ? 'This browser cannot draw the map' : 'The map stopped drawing'}
      </h2>
      <p>
        {cannotDraw
          ? 'The map needs WebGL 2. Update the browser, turn on graphics acceleration in its settings, or try another browser.'
          : 'It may come back by itself. If it does not, reload the page. Reloading loses an opened or drawn line.'}
      </p>
      <button type="button" className="retry-button" onClick={() => window.location.reload()}>
        Reload the page
      </button>
    </dialog>
  )
}
