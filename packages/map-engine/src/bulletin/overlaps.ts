import type { DangerLevel, RegionRating } from './read'

/**
 * Regions of a regional service, with those of METEOMONT and Livigno (ALPSOLUT) over the same
 * ground. From the shapes of eaws-regions in force on 22 December 2026, where the second covers 8 %
 * of the region or 10 km² of it. The largest left out is 5.5 km², a border the two draw apart.
 * Livigno has its own entry for the strips by its border, which METEOMONT covers too.
 */
const SECOND_SERVICE_REGIONS: Record<string, string[]> = {
  'IT-21-CN-01': ['IT-MeteoMont-06-7'],
  'IT-21-CN-02': ['IT-MeteoMont-06-6', 'IT-MeteoMont-06-7'],
  'IT-21-CN-03': ['IT-MeteoMont-06-5', 'IT-MeteoMont-06-6'],
  'IT-21-CN-04': ['IT-MeteoMont-06-5'],
  'IT-21-CN-05': ['IT-MeteoMont-06-4', 'IT-MeteoMont-06-5'],
  'IT-21-TO-01': ['IT-MeteoMont-06-4'],
  'IT-21-TO-02': ['IT-MeteoMont-06-3', 'IT-MeteoMont-06-4'],
  'IT-21-TO-03': ['IT-MeteoMont-06-3', 'IT-MeteoMont-06-4'],
  'IT-21-TO-04': ['IT-MeteoMont-06-3'],
  'IT-21-TO-05': ['IT-MeteoMont-06-3'],
  'IT-21-VB-01': ['IT-MeteoMont-06-1', 'IT-MeteoMont-06-2'],
  'IT-21-VB-02': ['IT-MeteoMont-06-1'],
  'IT-21-VB-03': ['IT-MeteoMont-06-1'],
  'IT-21-VC-01': ['IT-MeteoMont-06-2'],
  'IT-23-AO-01': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-02': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-03': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-04': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-05': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-06': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-07': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-08': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-09': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-10': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-11': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-12': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-13': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-14': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-15': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-16': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-17': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-18': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-19': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-20': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-21': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-22': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-23': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-24': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-25': ['IT-MeteoMont-VA-1'],
  'IT-23-AO-26': ['IT-MeteoMont-VA-1'],
  'IT-25-BG-01': ['IT-MeteoMont-04-2', 'IT-MeteoMont-04-3'],
  'IT-25-BG-02': ['IT-MeteoMont-04-3'],
  'IT-25-BS-01': ['IT-MeteoMont-04-1', 'IT-MeteoMont-04-3'],
  'IT-25-BS-02': ['IT-MeteoMont-04-2', 'IT-MeteoMont-04-3'],
  'IT-25-CO-01': ['IT-MeteoMont-04-1', 'IT-MeteoMont-04-3'],
  'IT-25-LC-01': ['IT-MeteoMont-04-2', 'IT-MeteoMont-04-3'],
  'IT-25-PV-01': ['IT-MeteoMont-04-4'],
  'IT-25-SO-01': ['IT-MeteoMont-04-1'],
  'IT-25-SO-02': ['IT-MeteoMont-04-1'],
  'IT-25-SO-03': ['IT-25-SO-LI', 'IT-MeteoMont-04-1'],
  'IT-25-SO-04': ['IT-MeteoMont-04-1', 'IT-MeteoMont-04-2'],
  'IT-25-SO-LI': ['IT-MeteoMont-04-1'],
  'IT-34-BL-01': ['IT-MeteoMont-02-1', 'IT-MeteoMont-02-2'],
  'IT-34-BL-02': ['IT-MeteoMont-02-1', 'IT-MeteoMont-02-2'],
  'IT-34-BL-03': ['IT-MeteoMont-02-1'],
  'IT-34-BL-04': ['IT-MeteoMont-02-1', 'IT-MeteoMont-02-2'],
  'IT-34-BL-05': ['IT-MeteoMont-02-3'],
  'IT-34-BL-06': ['IT-MeteoMont-02-2', 'IT-MeteoMont-02-3'],
  'IT-34-VI-01': ['IT-MeteoMont-02-3'],
  'IT-34-VR-01': ['IT-MeteoMont-02-3'],
  'IT-36-UD-01': ['IT-MeteoMont-01-3'],
  'IT-36-UD-02': ['IT-MeteoMont-01-2'],
  'IT-36-UD-03': ['IT-MeteoMont-01-1', 'IT-MeteoMont-01-2'],
  'IT-36-UD-04': ['IT-MeteoMont-01-1'],
  'IT-57-AP-01': ['IT-MeteoMont-10-2'],
  'IT-57-MC-01': ['IT-MeteoMont-10-1', 'IT-MeteoMont-10-2'],
  'IT-57-MC-02': ['IT-MeteoMont-10-1', 'IT-MeteoMont-10-2'],
  'IT-57-PU-01': ['IT-MeteoMont-10-1'],
}

export const secondRegions = (region: string): readonly string[] =>
  SECOND_SERVICE_REGIONS[region] ?? []

export interface PaintedRating {
  level: DangerLevel
  /** The region, of this or of the second service, that gives the level. */
  from: string
}

/** The higher of what the services with a bulletin there publish. Undefined: none does. */
export function paintedRating(
  regions: ReadonlyMap<string, RegionRating>,
  region: string,
): PaintedRating | undefined {
  let painted: PaintedRating | undefined
  for (const from of [region, ...secondRegions(region)]) {
    const level = regions.get(from)?.level
    if (level && level > (painted?.level ?? 0)) painted = { level, from }
  }
  return painted
}

/** What the map paints: every region with a level of its own or of a second service. */
export function paintedLevels(
  regions: ReadonlyMap<string, RegionRating>,
): ReadonlyMap<string, DangerLevel> {
  const levels = new Map<string, DangerLevel>()
  for (const region of [...regions.keys(), ...Object.keys(SECOND_SERVICE_REGIONS)]) {
    const painted = paintedRating(regions, region)
    if (painted) levels.set(region, painted.level)
  }
  return levels
}
