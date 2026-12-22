/** "850 m", "4.42 km". */
export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(2)} km`
}

/** Always in kilometres, so the figure does not change width while moving along a line. */
export const formatKm = (metres: number) => `${(metres / 1000).toFixed(2)} km`
