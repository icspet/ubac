import { blau, grafit } from '@ubac/design-tokens'
import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { firstAboveSlope } from '../layers/slope-layer'
import type { Dashing } from './draw'

export const TRACK_SOURCE = 'ubac-track'
export const TRACK_ENDS_SOURCE = 'ubac-track-ends'

/** `[lng, lat]`, and the elevation in metres when the file has it. */
export type TrackPosition = [number, number] | [number, number, number]
/** One list of positions per segment. */
export type TrackLines = TrackPosition[][]

type End = 'start' | 'end'

const iconId = (end: End) => `ubac-track-${end}`
const ICON_PIXEL_RATIO = 2

/**
 * A circle where the line starts and a square where it ends, so the two differ in shape and not
 * only in colour. Drawn at twice their size on screen.
 */
export function trackEndIconSvg(end: End): string {
  const shape =
    end === 'start'
      ? `<circle cx="16" cy="16" r="10" fill="${grafit[50]}" stroke="${grafit[950]}" stroke-width="5"/>`
      : `<rect x="6" y="6" width="20" height="20" rx="3" fill="${blau[400]}" ` +
        `stroke="${grafit[950]}" stroke-width="5"/>` +
        `<rect x="12" y="12" width="8" height="8" fill="${grafit[50]}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${shape}</svg>`
}

/**
 * A dark casing and the line in the data blue on it, both under the names; then the two ends, which
 * go over them.
 */
export function trackLayers(): LayerSpecification[] {
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  return [
    {
      id: 'ubac-track-casing',
      type: 'line',
      source: TRACK_SOURCE,
      layout,
      paint: { 'line-color': grafit[950], 'line-width': 7 },
    },
    {
      id: 'ubac-track-line',
      type: 'line',
      source: TRACK_SOURCE,
      filter: ['!=', ['get', 'straight'], true],
      layout,
      paint: { 'line-color': blau[400], 'line-width': 3.5 },
    },
    // A stretch that found no path to follow: dashes, so it is told apart without its colour.
    {
      id: 'ubac-track-straight',
      type: 'line',
      source: TRACK_SOURCE,
      filter: ['==', ['get', 'straight'], true],
      // Butt ends: round ones would close the gaps.
      layout: { 'line-cap': 'butt' },
      paint: { 'line-color': blau[400], 'line-width': 3.5, 'line-dasharray': [2, 1.5] },
    },
    {
      id: 'ubac-track-ends',
      type: 'symbol',
      source: TRACK_ENDS_SOURCE,
      layout: {
        'icon-image': ['concat', 'ubac-track-', ['get', 'end']],
        'icon-allow-overlap': true,
        // The marks must not hide the names around them.
        'icon-ignore-placement': true,
      },
    },
  ]
}

export function trackData(lines: TrackLines, properties: { straight?: boolean } = {}) {
  return {
    type: 'Feature' as const,
    properties,
    geometry: { type: 'MultiLineString' as const, coordinates: lines },
  }
}

/** A line with dashed parts: the two as features of their own. */
export const dashedTrackData = ({ solid, straight }: Dashing) => ({
  type: 'FeatureCollection' as const,
  features: [trackData(solid), trackData(straight, { straight: true })],
})

export function trackEnds(lines: TrackLines) {
  const ends: [End, TrackPosition | undefined][] = [
    ['start', lines[0]?.[0]],
    ['end', lines.at(-1)?.at(-1)],
  ]
  return {
    type: 'FeatureCollection' as const,
    features: ends.flatMap(([end, at]) =>
      at
        ? [
            {
              type: 'Feature' as const,
              properties: { end },
              geometry: { type: 'Point' as const, coordinates: at },
            },
          ]
        : [],
    ),
  }
}

/** The layer the track goes under: the first one above the slope, so names stay on top. */
export const trackBeforeId = firstAboveSlope

async function addEndIcons(map: MapLibreMap, signal: AbortSignal): Promise<void> {
  for (const end of ['start', 'end'] as const) {
    if (map.hasImage(iconId(end))) continue
    const image = new Image()
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trackEndIconSvg(end))}`
    await image.decode()
    if (signal.aborted || map.hasImage(iconId(end))) continue
    map.addImage(iconId(end), image, { pixelRatio: ICON_PIXEL_RATIO })
  }
}

/** Draws the line, or replaces the one there. The style must be parsed. */
export async function showTrack(
  map: MapLibreMap,
  lines: TrackLines,
  signal: AbortSignal,
  dashes?: Dashing,
): Promise<void> {
  await addEndIcons(map, signal)
  if (signal.aborted) return
  const data = {
    [TRACK_SOURCE]: dashes ? dashedTrackData(dashes) : trackData(lines),
    [TRACK_ENDS_SOURCE]: trackEnds(lines),
  }
  for (const [id, value] of Object.entries(data)) {
    const source = map.getSource<GeoJSONSource>(id)
    if (source) source.setData(value)
    else map.addSource(id, { type: 'geojson', data: value })
  }
  const before = trackBeforeId(map.getLayersOrder())
  for (const layer of trackLayers()) {
    // The marks go on top of everything: a descent often starts right under a summit's triangle.
    if (!map.getLayer(layer.id)) map.addLayer(layer, layer.type === 'line' ? before : undefined)
  }
}

/** Takes the line off the map, with its data. Does nothing if there is none. */
export function removeTrack(map: MapLibreMap): void {
  for (const { id } of trackLayers()) if (map.getLayer(id)) map.removeLayer(id)
  for (const id of [TRACK_SOURCE, TRACK_ENDS_SOURCE]) {
    if (map.getSource(id)) map.removeSource(id)
  }
}
