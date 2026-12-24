import {
  amountText,
  FORECAST_CREDIT,
  FORECAST_MODELS,
  FREEZING_MODEL,
  forecastPlace,
  forecastUrl,
  formatForecastTime,
  formatReadingElevation,
  type ModelValue,
  onlyModel,
  setCredit,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { Info } from './Info'
import { placeDetail } from './placeDetail'
import { type Forecast, useForecast } from './useForecast'

interface Props {
  map: MapLibreMap | null
  point: { lat: number; lng: number }
  elevation: number
  /** A button of the line goes away with the focus on it: the focus has to go somewhere. */
  onFocusLost: () => void
}

type Ready = Extract<Forecast, { status: 'ready' }>

/** New snow of the next 24 hours on the point card, with the rest behind an "i" (spec 012). */
export function PointForecast({ map, point, elevation, onFocusLost }: Props) {
  const url = forecastUrl(forecastPlace(point, elevation))
  const [forecast, retry] = useForecast(url)
  const ready = forecast.status === 'ready' ? forecast : null
  const snow = ready && amountText(ready.summary.snow24, 'cm')
  const only = ready && onlyModel(ready.summary.snow24)
  // Its sources are in the map attribution too, for as long as it is on the card.
  const credited = ready !== null
  useEffect(() => {
    if (!map || !credited) return
    setCredit(map, 'forecast', FORECAST_CREDIT)
    return () => setCredit(map, 'forecast')
  }, [map, credited])
  // Loading, failed, nothing to say and a real zero never read alike (FR-004).
  const words = {
    loading: 'Loading forecast',
    failed: 'Forecast did not load',
    ready: 'No data for this place',
  }[forecast.status]

  return (
    <div className="forecast">
      <div className="forecast__text">
        <span className="forecast__label">
          {only ? `Snow 24 h, ${only} only` : 'New snow, next 24 h'}
        </span>
        <span className={snow ? 'forecast__value' : 'forecast__value forecast__value--words'}>
          {snow ?? words}
        </span>
        <span className="forecast__note">Forecast, not avalanche danger</span>
      </div>
      {forecast.status === 'failed' && (
        <button
          type="button"
          className="forecast__retry"
          onClick={() => {
            onFocusLost()
            retry()
          }}
        >
          Try again
        </button>
      )}
      {ready && (
        <FocusKept key={url} onLost={onFocusLost}>
          <Info label="Forecast details" place={placeDetail}>
            <Detail forecast={ready} />
          </Info>
        </FocusKept>
      )}
    </div>
  )
}

/** Tells when what it holds is taken away with the focus inside, as an answer too old is. */
function FocusKept({ onLost, children }: { onLost: () => void; children: ReactNode }) {
  const held = useRef<HTMLSpanElement>(null)
  const lost = useRef(onLost)
  lost.current = onLost
  useLayoutEffect(() => {
    const element = held.current
    return () => {
      if (element?.contains(document.activeElement)) lost.current()
    }
  }, [])
  return (
    <span className="forecast__more" ref={held}>
      {children}
    </span>
  )
}

const noData = <span className="forecast__none">No data</span>

interface AmountProps {
  name: string
  unit: 'cm' | 'mm'
  day: ModelValue[]
  threeDays: ModelValue[]
}

function Amounts({ name, unit, day, threeDays }: AmountProps) {
  const cell = (values: ModelValue[]) => {
    const only = onlyModel(values)
    return (
      <td>
        {amountText(values, unit) ?? noData}
        {only && <small>{only} only</small>}
      </td>
    )
  }
  return (
    <tr>
      <th scope="row">{name}</th>
      {cell(day)}
      {cell(threeDays)}
    </tr>
  )
}

function Detail({ forecast: { summary, runs, askedAt } }: { forecast: Ready }) {
  return (
    <>
      <table className="forecast__table">
        <thead>
          <tr>
            <td />
            <th scope="col">24 h</th>
            <th scope="col">72 h</th>
          </tr>
        </thead>
        <tbody>
          <Amounts name="New snow" unit="cm" day={summary.snow24} threeDays={summary.snow72} />
          <Amounts name="Rain" unit="mm" day={summary.rain24} threeDays={summary.rain72} />
          <tr>
            <th scope="row">Highest 0 °C level</th>
            <td>
              {summary.freezing === null ? (
                noData
              ) : (
                <>
                  {formatReadingElevation(summary.freezing)}
                  <small>{FREEZING_MODEL.name}</small>
                </>
              )}
            </td>
            <td />
          </tr>
        </tbody>
      </table>
      <dl className="forecast__facts">
        {FORECAST_MODELS.map((model, i) => (
          <div key={model.id}>
            <dt>{runs[i] === undefined ? `${model.name}, asked` : `${model.name} run`}</dt>
            <dd>{formatForecastTime(runs[i] ?? askedAt)}</dd>
          </div>
        ))}
      </dl>
      <p className="forecast__small">
        Ranges go from the lower model to the higher one. A model averages kilometres of ground and
        does not see wind drifts: the slope beside this one can differ a lot.
      </p>
      <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
        Official avalanche bulletins
      </a>
      <p className="forecast__small">
        Weather data by{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noopener">
          Open-Meteo.com
        </a>
        , from DWD ICON-EU and ECMWF IFS,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">
          CC BY 4.0
        </a>
        .
      </p>
    </>
  )
}
