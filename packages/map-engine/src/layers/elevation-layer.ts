import { altitud } from '@ubac/design-tokens'
import type { ColorReliefLayerSpecification } from 'maplibre-gl'

export const ELEVATION_LAYER = 'elevation'

const BAND_METRES = 500

export interface ElevationBand {
  /** Lowest elevation of the band, in metres. The first one also takes anything below it. */
  from: number
  label: string
  colour: string
}

export const ELEVATION_BANDS: readonly ElevationBand[] = altitud.map((colour, i) => {
  const from = i * BAND_METRES
  const to = from + BAND_METRES
  const label =
    i === 0 ? `Below ${to} m` : i === altitud.length - 1 ? `Above ${from} m` : `${from}–${to} m`
  return { from, label, colour }
})

export function elevationBand(metres: number): ElevationBand {
  const band = ELEVATION_BANDS.findLast((b) => metres >= b.from) ?? ELEVATION_BANDS[0]
  if (!band) throw new Error('No elevation bands')
  return band
}

/**
 * The terrain painted in flat bands of elevation. MapLibre takes only an `interpolate` here, so
 * each step is two stops 1 m apart.
 */
export function elevationLayer(source: string): ColorReliefLayerSpecification {
  const stops = ELEVATION_BANDS.slice(1).flatMap((band, i) => [
    band.from - 1,
    altitud[i] as string,
    band.from,
    band.colour,
  ])
  return {
    id: ELEVATION_LAYER,
    type: 'color-relief',
    source,
    layout: { visibility: 'none' },
    paint: {
      'color-relief-color': [
        'interpolate',
        ['linear'],
        ['elevation'],
        ...stops,
      ] as unknown as NonNullable<
        ColorReliefLayerSpecification['paint']
      >['color-relief-color'] & {},
    },
  }
}
