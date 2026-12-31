import { type Colours, ELEVATION_BANDS, ELEVATION_LAYER, HILLSHADE_SOURCE } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LoadingColours } from './LoadingColours'
import { RELIEF_NOTE } from './ReliefLegend'
import { useReveal } from './useReveal'
import { ViewPanel } from './ViewPanel'

/** Highest band first, as on a mountain. */
const bands = ELEVATION_BANDS.toReversed()

const COLOURS: Colours = {
  source: HILLSHADE_SOURCE,
  layers: [[ELEVATION_LAYER, 'color-relief-opacity']],
}

export function ElevationLegend({ map }: { map: MapLibreMap | null }) {
  const colours = useReveal(map, COLOURS, { prefetch: 'elevation' })

  return (
    <ViewPanel
      map={map}
      view="elevation"
      label="Elevation legend"
      slots={{
        title: 'Elevation',
        aside: 'km',
        loading: <LoadingColours state={colours} />,
        strip: (
          <ul className="legend__list">
            {bands.map((band) => (
              <li key={band.from} className="legend__row">
                <span className="legend__swatch" style={{ background: band.colour }} />
                {/* The sheet of a phone says each band by where it starts. */}
                <span className="legend__figure" data-short={band.from / 1000}>
                  {band.label}
                </span>
              </li>
            ))}
          </ul>
        ),
        // The high bands are close to white, and the hillshade is over them.
        note: <p className="legend__note">{RELIEF_NOTE}</p>,
        warning: <GlacierNote map={map} view="elevation" />,
        details: <p className="legend__note">Elevation data: Mapterhorn.</p>,
      }}
      wide={(s) => (
        <>
          <LegendBox>{s.warning}</LegendBox>
          <div className="legend__head">
            <h2 className="legend__title">{s.title}</h2>
            <Info label="Elevation details">
              {s.note}
              {s.details}
            </Info>
            {/* After the "i", so that the words never push it along. */}
            {s.loading}
          </div>
          {s.strip}
        </>
      )}
    />
  )
}
