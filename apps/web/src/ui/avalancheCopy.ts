import { NOT_ZERO_DANGER } from '@ubac/map-engine'

/** The European Avalanche Warning Services: its map leads to each service's bulletin. */
export const BULLETINS_URL = 'https://www.avalanches.org/'

/** Required by spec 007 (FR-002, FR-006): in the legend and in the card. */
export const NOTES = [
  'Highest danger of the day in each region. It can change with elevation and aspect.',
  NOT_ZERO_DANGER,
] as const
