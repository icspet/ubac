export interface Bbox {
  west: number
  south: number
  east: number
  north: number
}

/**
 * The same boxes as `packages/slope-build/src/regions.ts` (`muntanya.test.ts` checks it), so
 * the labels cover what the slope covers.
 */
export const REGIONS = {
  pyrenees: { bbox: { west: -2.0, south: 42.2, east: 3.4, north: 43.1 } },
  alps: { bbox: { west: 5.5, south: 43.8, east: 15.5, north: 48.0 } },
} as const satisfies Record<string, { bbox: Bbox }>

export type RegionName = keyof typeof REGIONS

export const isRegion = (name: string): name is RegionName => name in REGIONS
