import { readFileSync } from 'node:fs'
import { offsetOf } from './winter-mock'

/** Where a tile of the slope fixture lies in its file, as the app asks for it. */
export const classTileOffset = (z: number, x: number, y: number) =>
  offsetOf(
    new Uint8Array(
      readFileSync(new URL('./fixtures/slope/slope-6-32-23.pmtiles', import.meta.url)),
    ),
    z,
    x,
    y,
  )
