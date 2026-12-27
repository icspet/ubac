import type { Map as MapLibreMap, MapSourceDataEvent } from 'maplibre-gl'
import { useEffect, useState } from 'react'

/**
 * Whether the tiles on the map hold something of these layers, from each layer's first zoom.
 * `layerIds` is a function of the map engine, the same one on every render.
 *
 * It asks the tiles and not what is drawn: `queryRenderedFeatures` misses drawn ground on a tilted
 * map. A tile reaches past the screen, so this errs towards saying yes.
 */
export function useInView(map: MapLibreMap | null, layerIds: () => string[]): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!map) return
    let found = false
    let frame = 0
    // Before the style is read there are no layers to ask.
    const asked = () => layerIds().flatMap((id) => map.getLayer(id) ?? [])
    const has = () =>
      // Stops at the first layer that has any.
      asked().some(
        (layer) =>
          map.getZoom() >= (layer.minzoom ?? 0) &&
          map.querySourceFeatures(layer.source, {
            sourceLayer: layer.sourceLayer as string,
            filter: map.getFilter(layer.id) as never,
            validate: false,
          }).length > 0,
      )
    const check = () => {
      cancelAnimationFrame(frame)
      frame = 0
      found = has()
      setSeen(found)
    }
    // At most once a frame.
    const soon = () => {
      frame ||= requestAnimationFrame(check)
    }
    // A tile that arrives can only add: nothing is asked again once something is found. Waiting for
    // `idle` alone would leave the ice drawn with no warning while other sources load.
    const onData = (event: MapSourceDataEvent) => {
      if (!found && event.tile && asked().some((layer) => layer.source === event.sourceId)) soon()
    }
    check()
    map.on('sourcedata', onData)
    map.on('moveend', soon)
    map.on('idle', soon)
    return () => {
      cancelAnimationFrame(frame)
      map.off('sourcedata', onData)
      map.off('moveend', soon)
      map.off('idle', soon)
    }
  }, [map, layerIds])
  return seen
}
