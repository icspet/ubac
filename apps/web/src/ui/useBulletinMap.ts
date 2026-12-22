import {
  BULLETIN_FILL,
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
} from '@ubac/map-engine'
import type { Map as MapLibreMap, MapMouseEvent, PointLike } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'

export interface Tapped {
  region: string
  /** Regions of a second service under the same point. */
  others: string[]
}

interface State {
  day: string
  levels: ReadonlyMap<string, DangerLevel>
  loading: boolean
}

const CREDIT =
  'Avalanche bulletins: <a href="https://avalanche.report/">avalanche.report</a> and each service. ' +
  'Regions: <a href="https://gitlab.com/eaws/eaws-regions">EAWS</a>'

/**
 * Shows the region layers while the view is on, and reports taps on them. They are added the first
 * time and then stay, hidden: nothing is asked for while no layer of the source is visible.
 */
export function useBulletinMap(
  map: MapLibreMap | null,
  { day, levels, loading }: State,
  onTap: (tapped: Tapped | null) => void,
) {
  const [shapesFailed, setShapesFailed] = useState(false)
  const tapRef = useRef(onTap)
  tapRef.current = onTap

  useEffect(() => {
    if (!map) return
    const paint = () => {
      if (!map.getSource(BULLETIN_SOURCE)) {
        map.addSource(BULLETIN_SOURCE, {
          type: 'vector',
          url: `pmtiles://${REGIONS_URL}`,
          attribution: CREDIT,
        })
      }
      for (const [name, image] of Object.entries(bulletinImages())) {
        if (!map.hasImage(name)) map.addImage(name, image, { pixelRatio: 2 })
      }
      // Above the relief and the slope, below the lines and names.
      showBulletinLayers(map as unknown as BulletinMap, { day, levels, loading }, SLOPE_LAYER)
    }
    // Before the style is parsed it has no layers, and nothing can be added.
    const ready = map.getLayer(SLOPE_LAYER) !== undefined
    if (ready) paint()
    else map.once('style.load', paint)
    return () => {
      map.off('style.load', paint)
    }
  }, [map, day, levels, loading])

  useEffect(() => {
    if (!map) return
    let failed = false
    const onError = (event: object) => {
      const { sourceId } = event as { sourceId?: unknown }
      if (sourceId !== BULLETIN_SOURCE) return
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
      // A failed source is taken away, so that coming back reads it again.
      for (const layer of map.getStyle().layers) {
        if ('source' in layer && layer.source === BULLETIN_SOURCE) map.removeLayer(layer.id)
      }
      map.removeSource(BULLETIN_SOURCE)
    }
  }, [map])

  return { shapesFailed }
}
