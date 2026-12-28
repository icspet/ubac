import { DAY } from './bulletin-mock'
import { at } from './sloped-dem'

/** An invented bulletin for a point of the sloped relief, for the specs of the point card. */

/** An invented relief whose north half faces north and whose south half faces south. */
export const BANDS: [number, number][] = [
  [256, -20],
  [512, 20],
]
// Both in the recorded shape of ES-AR-18 alone, above 3000 m.
export const NORTH = at(150, 128)
export const SOUTH = at(400, 128)

export const link = ([lng, lat]: [number, number]) =>
  `/?point=${lat.toFixed(5)},${lng.toFixed(5)}#12/${lat.toFixed(4)}/${lng.toFixed(4)}`

export const FILE = `${DAY}-ES-AR.json`
export const RATINGS = `${DAY}.ratings.json`
export const rating = (mainValue: string, elevation: object, validTimePeriod = 'all_day') => ({
  mainValue,
  elevation,
  validTimePeriod,
})

/** 2 below 2000 m and 3 above, with a wind slab on the north-eastern side. */
export const bulletin = (
  dangerRatings = [
    rating('moderate', { upperBound: '2000' }),
    rating('considerable', { lowerBound: '2000' }),
  ],
) => ({
  bulletins: [
    {
      regions: [{ regionID: 'ES-AR-18' }],
      validTime: { startTime: '2026-12-21T16:00:00+01:00', endTime: '2026-12-22T18:00:00+01:00' },
      source: { provider: { name: 'Aludes Aragón', website: 'https://aludes.aragon.es/' } },
      dangerRatings,
      avalancheProblems: [
        { problemType: 'wind_slab', aspects: ['N', 'NE', 'E'], elevation: { lowerBound: '2000' } },
      ],
    },
  ],
})

export const ratings = (level?: number) => ({
  maxDangerRatings: level ? { 'ES-AR-18': level } : {},
})

const FILES = { [FILE]: bulletin(), [RATINGS]: ratings(3) }

export const SPLIT = bulletin([
  rating('moderate', { lowerBound: '2000' }, 'earlier'),
  rating('high', { lowerBound: '2000' }, 'later'),
])
