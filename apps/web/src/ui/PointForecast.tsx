import {
  amountText,
  FORECAST_MODELS,
  FREEZING_MODEL,
  forecastPlace,
  forecastUrl,
  formatForecastTime,
  formatReadingElevation,
  type ModelValue,
  onlyModel,
} from '@ubac/map-engine'
import { BULLETINS_URL } from './avalancheCopy'
import { Info } from './Info'
import { placeDetail } from './placeDetail'
import { type Forecast, useForecast } from './useForecast'
import './PointForecast.css'

interface Props {
  point: { lat: number; lng: number }
  elevation: number
  /** The retry button goes away when pressed, so the focus has to go somewhere. */
  onRetry: () => void
}

type Ready = Extract<Forecast, { status: 'ready' }>

/** New snow of the next 24 hours on the point card, with the rest behind an "i" (spec 012). */
export function PointForecast({ point, elevation, onRetry }: Props) {
  const url = forecastUrl(forecastPlace(point, elevation))
  const [forecast, retry] = useForecast(url)
  const ready = forecast.status === 'ready' ? forecast : null
  const snow = ready && amountText(ready.summary.snow24, 'cm')
  const only = ready && onlyModel(ready.summary.snow24)
  // Loading, failed, nothing to say and a real zero never read alike (FR-004).
  const words = {
    loading: 'Loading forecast',
    failed: 'Forecast did not load',
    ready: 'No new snow forecast here',
  }[forecast.status]

  return (
    <div className="forecast">
      <div className="forecast__text">
        <span className="forecast__label">
          {only ? `New snow, 24 h, ${only} only` : 'New snow, next 24 h'}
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
            onRetry()
            retry()
          }}
        >
          Try again
        </button>
      )}
      {ready && (
        <Info key={url} label="Forecast details" place={placeDetail}>
          <Detail forecast={ready} />
        </Info>
      )}
    </div>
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
        </tbody>
      </table>
      <dl className="forecast__facts">
        <div>
          <dt>Highest 0 °C level, next 24 h</dt>
          <dd>
            {summary.freezing === null ? (
              noData
            ) : (
              <>
                {formatReadingElevation(summary.freezing)} <small>{FREEZING_MODEL.name}</small>
              </>
            )}
          </dd>
        </div>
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
