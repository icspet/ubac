import { type ContextMap, watchContext } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type DialogHTMLAttributes, type ReactNode, type Ref, useEffect, useRef } from 'react'

interface ReloadDialogProps extends DialogHTMLAttributes<HTMLDialogElement> {
  ref: Ref<HTMLDialogElement>
  title: string
  children: ReactNode
}

/** What the app says when only a reload is sure to help. */
function ReloadDialog({ title, children, ...dialog }: ReloadDialogProps) {
  return (
    <dialog
      className="map-lost surface"
      aria-labelledby="map-lost-title"
      onCancel={(event) => event.preventDefault()}
      {...dialog}
    >
      <h2 id="map-lost-title">{title}</h2>
      <p>{children}</p>
      <button type="button" className="retry-button" onClick={() => window.location.reload()}>
        Reload the page
      </button>
    </dialog>
  )
}

/** In the place of the whole app, after an error that nothing caught: React takes the app away. */
export function AppStopped() {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <ReloadDialog
      ref={dialog}
      title="The app stopped"
      // As below: Escape does not leave an empty page.
      onClose={() => dialog.current?.showModal()}
    >
      An error closed the map. Reload the page to open it again. An opened or drawn line is lost.
    </ReloadDialog>
  )
}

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
    <ReloadDialog
      ref={dialog}
      title={cannotDraw ? 'This browser cannot draw the map' : 'The map stopped drawing'}
      data-lost={cannotDraw ? undefined : ''}
      // A second Escape closes it all the same.
      onClose={() => {
        if (lost.current) dialog.current?.showModal()
      }}
    >
      {cannotDraw
        ? 'The map needs WebGL 2. Update the browser, turn on graphics acceleration in its settings, or try another browser.'
        : 'It may come back by itself. If it does not, reload the page. Reloading loses an opened or drawn line.'}
    </ReloadDialog>
  )
}
