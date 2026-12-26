import {
  BULLETIN_FILL,
  BULLETIN_GAPS_SOURCE,
  BULLETIN_NONE,
  BULLETIN_OTHER,
  BULLETIN_SOURCE,
  type BulletinMap,
  bulletinImages,
  type DangerLevel,
  hideBulletinLayers,
  REGIONS_URL,
  SLOPE_LAYER,
  showBulletinLayers,
  whenSourceRead,
} from '@ubac/map-engine'
import type { Map as MapLibreMap, MapMouseEvent, PointLike } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import gapsUrl from '../map/bulletin-gaps.geojson?url'

export interface Tapped {
  region: string
  /** Regions of a second service under the same point. */
  others: string[]
}

const SOURCES: readonly unknown[] = [BULLETIN_SOURCE, BULLETIN_GAPS_SOURCE]

interface State {
  day: string
  levels: ReadonlyMap<string, DangerLevel>
  loading: boolean
}

export const BULLETIN_CREDIT =
  'Avalanche bulletins: <a href="https://avalanche.report/">avalanche.report</a> and each service. ' +
  'Regions: <a href="https://gitlab.com/eaws/eaws-regions">EAWS</a>'

/**
 * Shows the region layers while the view is on, and reports taps on them. They are added the first
 * time and then stay, hidden: nothing is asked for while no layer of the source is visible.
 *
 * A new day goes on the map once the regions have read the last change (see `whenSourceRead`), so
 * of several quick changes only the last is read. `pending`: the map does not have this day yet.
 * `hadColours`: the regions may still hold the colours of another state, from this visit or one
 * before.
 */
export function useBulletinMap(
  map: MapLibreMap | null,
  { day, levels, loading }: State,
  onTap: (tapped: Tapped | null) => void,
) {
  const [shapesFailed, setShapesFailed] = useState(false)
  const tapRef = useRef(onTap)
  tapRef.current = onTap
  const wanted = `${day} ${loading} ${[...levels].join()}`
  const [applied, setApplied] = useState<string>()
  // The source stays after a visit, with what it painted then.
  const coloured = useRef(map?.getSource(BULLETIN_SOURCE) !== undefined)
  const hadColours = coloured.current

  useEffect(() => {
    if (!map) return
    const paint = () => {
      if (!map.getSource(BULLETIN_SOURCE)) {
        map.addSource(BULLETIN_SOURCE, {
          type: 'vector',
          url: `pmtiles://${REGIONS_URL}`,
          attribution: BULLETIN_CREDIT,
        })
      }
      if (!map.getSource(BULLETIN_GAPS_SOURCE)) {
        map.addSource(BULLETIN_GAPS_SOURCE, { type: 'geojson', data: gapsUrl })
      }
      for (const [name, image] of Object.entries(bulletinImages())) {
        if (!map.hasImage(name)) map.addImage(name, image, { pixelRatio: 2 })
      }
      // Above the relief and the slope, below the lines and names.
      showBulletinLayers(map as unknown as BulletinMap, { day, levels, loading }, SLOPE_LAYER)
      if (levels.size > 0) coloured.current = true
      setApplied(wanted)
    }
    let stop = () => {}
    const paintWhenRead = () => {
      // With no layers yet there is nothing being read for another day.
      if (!map.getLayer(BULLETIN_FILL)) paint()
      else stop = whenSourceRead(map, BULLETIN_SOURCE, paint)
    }
    // Before the style is parsed it has no layers, and nothing can be added.
    const ready = map.getLayer(SLOPE_LAYER) !== undefined
    if (ready) paintWhenRead()
    else map.once('style.load', paintWhenRead)
    return () => {
      map.off('style.load', paintWhenRead)
      stop()
    }
  }, [map, day, levels, loading, wanted])

  useEffect(() => {
    if (!map) return
    let failed = false
    const onError = (event: object) => {
      const { sourceId } = event as { sourceId?: unknown }
      if (!SOURCES.includes(sourceId)) return
      failed = true
      setShapesFailed(true)
    }
    const lookUp = (point: PointLike) => {
      if (!map.getLayer(BULLETIN_FILL)) return
      const found = map.queryRenderedFeatures(point, {
        layers: [BULLETIN_FILL, BULLETIN_NONE, BULLETIN_OTHER],
      })
      const ids = (other: boolean) => [
        ...new Set(
          found
            .filter((f) => (f.layer.id === BULLETIN_OTHER) === other)
            .map((f) => String(f.properties.id)),
        ),
      ]
      const others = ids(true)
      const region = ids(false)[0] ?? others.shift()
      tapRef.current(region ? { region, others } : null)
    }
    const onClick = (event: MapMouseEvent) => lookUp(event.point)
    // Enter on the focused map opens the region at its centre.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      lookUp(map.project(map.getCenter()))
    }
    const canvas = map.getCanvas()
    map.on('error', onError)
    map.on('click', onClick)
    canvas.addEventListener('keydown', onKey)
    return () => {
      map.off('error', onError)
      map.off('click', onClick)
      canvas.removeEventListener('keydown', onKey)
      // The map may be gone already, when the whole app unmounts.
      if (!map.style) return
      hideBulletinLayers(map as unknown as BulletinMap)
      if (!failed) return
      // The sources are taken away, so that coming back reads them again.
      for (const layer of map.getStyle().layers) {
        if ('source' in layer && SOURCES.includes(layer.source)) map.removeLayer(layer.id)
      }
      map.removeSource(BULLETIN_SOURCE)
      map.removeSource(BULLETIN_GAPS_SOURCE)
    }
  }, [map])

  return { shapesFailed, pending: applied !== wanted, hadColours }
}
