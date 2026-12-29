import { type Colours, ELEVATION_BANDS, ELEVATION_LAYER, HILLSHADE_SOURCE } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LoadingColours } from './LoadingColours'
import { legendHeight } from './publishHeight'
import { RELIEF_NOTE } from './ReliefLegend'
import { UnknownKey } from './UnknownKey'
import { useReveal } from './useReveal'

/** Highest band first, as on a mountain. */
const bands = ELEVATION_BANDS.toReversed()

const COLOURS: Colours = {
  source: HILLSHADE_SOURCE,
  layers: [[ELEVATION_LAYER, 'color-relief-opacity']],
}

export function ElevationLegend({ map }: { map: MapLibreMap | null }) {
  const colours = useReveal(map, COLOURS, { prefetch: 'elevation' })

  return (
    <section
      ref={legendHeight}
      className="legend legend--elevation surface"
      aria-label="Elevation legend"
    >
      <LegendBox>
        <GlacierNote map={map} view="elevation" />
      </LegendBox>
      <div className="legend__head">
        <h2 className="legend__title">Elevation</h2>
        <Info label="Elevation details">
          {/* The high bands are close to white, and the hillshade is over them. */}
          <p className="legend__note">{RELIEF_NOTE}</p>
          <p className="legend__note">Elevation data: Mapterhorn.</p>
        </Info>
        {/* After the "i", so that the words never push it along. */}
        <LoadingColours state={colours} />
      </div>
      <ul className="legend__list">
        {bands.map((band) => (
          <li key={band.from} className="legend__row">
            <span className="legend__swatch" style={{ background: band.colour }} />
            <span className="legend__figure">{band.label}</span>
          </li>
        ))}
        {/* The elevation covers all the map: only a read can fail. */}
        <UnknownKey>Not loaded</UnknownKey>
      </ul>
    </section>
  )
}
