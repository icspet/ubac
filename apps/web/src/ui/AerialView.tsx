import {
  AERIAL_MIN_ZOOM,
  AERIAL_SERVICES,
  type AerialServiceId,
  aerialSource,
  createAerialLayer,
  servicesIn,
  setCredit,
  viewFootprint,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { GlacierNote } from './GlacierNote'
import { LegendBox } from './LegendBox'
import { LegendTrouble } from './LegendTrouble'
import { LoadingColours } from './LoadingColours'
import { privateFetch } from './privateFetch'
import { ViewPanel } from './ViewPanel'

export const PHOTO_NOTE = "Photo from a past flight, not today's snow. Dates vary by place."

const TIMEOUT_MS = 20_000
export const fetchPhoto = (url: string, signal: AbortSignal) =>
  privateFetch(url, signal, TIMEOUT_MS)

/** What the map has now: the services with ground in view, and how their tiles are doing. */
interface Photo {
  far: boolean
  inView: AerialServiceId[]
  /** With a blank tile in view. */
  failed: AerialServiceId[]
  /** Of those, the ones with no photo on the map at all. */
  lost: AerialServiceId[]
  loading: boolean
}

const START: Photo = { far: false, inView: [], failed: [], lost: [], loading: false }

const named = (ids: readonly AerialServiceId[]) =>
  AERIAL_SERVICES.filter((service) => ids.includes(service.id))
    .map((service) => service.name)
    .join(', ')

/**
 * Puts the photo on the map while it is mounted, and follows what the view has: which services,
 * whether their tiles are still coming and which of them failed.
 */
function useAerialLayer(map: MapLibreMap | null) {
  const [photo, setPhoto] = useState<Photo>(START)
  const retry = useRef<() => void>(() => {})

  useEffect(() => {
    if (!map) return
    const layer = createAerialLayer(map, fetchPhoto)
    let inView: AerialServiceId[] = []

    const read = () => {
      const far = map.getZoom() < AERIAL_MIN_ZOOM
      const loading = inView.some((id) => {
        const source = aerialSource(id)
        return map.getSource(source) !== undefined && !map.isSourceLoaded(source)
      })
      const failed = inView.filter(layer.failed)
      const lost = failed.filter((id) => !layer.hasPhoto(id))
      const next: Photo = { far, inView, failed, lost, loading }
      // The same answer keeps the state, so the legend and the credit are not redone.
      setPhoto((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
    }
    const look = () => {
      const { clientWidth: width, clientHeight: height } = map.getContainer()
      const outline = viewFootprint(
        width,
        height,
        map.getPitch(),
        map.getVerticalFieldOfView(),
      ).map((point) => {
        const { lng, lat } = map.unproject(point)
        return [lng, lat] as const
      })
      inView = map.getZoom() < AERIAL_MIN_ZOOM ? [] : servicesIn(outline).map((s) => s.id)
      read()
    }
    // The failed tiles are read from the watch the map was made with, which hears of them first.
    retry.current = () => {
      for (const { id } of AERIAL_SERVICES) layer.retry(id)
      read()
    }

    look()
    map.on('moveend', look)
    // The terrain loads after a move ends, and moves the ground under the screen's corners.
    map.on('idle', look)
    map.on('sourcedataloading', read)
    map.on('sourcedata', read)
    map.on('error', read)
    return () => {
      map.off('moveend', look)
      map.off('idle', look)
      map.off('sourcedataloading', read)
      map.off('sourcedata', read)
      map.off('error', read)
      layer.destroy()
    }
  }, [map])

  return { ...photo, retry: () => retry.current() }
}

/** The legend of the aerial view. Nothing is asked of a photo service while it is not mounted. */
export function AerialView({ map }: { map: MapLibreMap | null }) {
  const { far, inView, failed, lost, loading, retry } = useAerialLayer(map)
  // Named and credited while any of its photo is on the map, even with a tile missing.
  const shown = inView.filter((id) => !lost.includes(id))
  const names = named(shown)

  // Two services may show the same source: it is credited once.
  const credit = [
    ...new Set(AERIAL_SERVICES.filter((s) => shown.includes(s.id)).flatMap((s) => s.credit)),
  ].join(', ')
  useEffect(() => {
    if (!map || !credit) return
    setCredit(map, 'aerial', `Photo: ${credit}`)
    return () => setCredit(map, 'aerial')
  }, [map, credit])

  // No photo, loading and failed never read alike (spec 013, FR-008).
  const status = far
    ? 'Zoom in to see the photo'
    : !map
      ? ''
      : inView.length === 0
        ? 'No aerial photo here'
        : failed.length > 0
          ? `Cannot load the photo from ${named(failed)}.`
          : ''

  return (
    <ViewPanel
      map={map}
      view="aerial"
      label="Aerial legend"
      slots={{
        title: 'Aerial',
        status: <LegendTrouble said={status} retry={failed.length > 0 && retry} />,
        warning: <GlacierNote map={map} view="aerial" />,
        loading: <LoadingColours state={loading ? 'loading' : 'shown'} loading="Loading photo" />,
        note: <p className="legend__note">{PHOTO_NOTE}</p>,
        source: names && <p className="legend__note">Photo: {names}.</p>,
      }}
      wide={(s) => (
        <>
          {/* First in the box, which hangs from its bottom: it comes and goes without moving what
              is under it. */}
          <LegendBox>
            {s.status}
            {s.warning}
          </LegendBox>
          <div className="legend__head">
            <h2 className="legend__title">{s.title}</h2>
            {s.loading}
          </div>
          {s.note}
          {s.source}
        </>
      )}
    />
  )
}
