/**
 * Brand colours for code that cannot read CSS variables (MapLibre styles, canvas).
 * Source of truth: tokens.json / tokens.css, copied from the brand kit (Nit polar v1).
 */
export const grafit = {
  50: '#F5F5F2',
  100: '#E8E8E5',
  200: '#D4D4D2',
  300: '#B7B7B6',
  400: '#90969D',
  500: '#70757D',
  600: '#565B64',
  700: '#3A3F4A',
  800: '#292E37',
  900: '#191A1D',
  950: '#0E0F12',
} as const

export const blau = {
  50: '#EBF4FF',
  100: '#D6E8FF',
  200: '#B2D4FF',
  300: '#88BCFF',
  400: '#5CA4FF',
  500: '#3B89F0',
  600: '#1E6FD2',
  700: '#1557A6',
  800: '#104280',
  900: '#0B2D57',
  950: '#071C36',
} as const

/** Slope classes. Warm colours are reserved for slope and avalanche data only. Provisional. */
export const risc = {
  30: '#F2D33B',
  35: '#F29A2E',
  40: '#E5482F',
  45: '#9B3FB5',
} as const

/**
 * The grade a resort gives its ski pistes, painted only where no slope or danger colour is on the
 * map. `vora` outlines the black one on the dark map.
 */
export const pista = {
  verd: '#2FB36A',
  blau: '#2F6FE4',
  vermell: '#E0315E',
  negre: '#0E0F12',
  vora: '#E8E8E5',
} as const

/**
 * Glacier surface, painted as a light hatch. Cool, pale and unlike water, the filter's blue and
 * the stripes of no data.
 */
export const glacera = '#BDEAF2'

/**
 * Elevation bands, lowest first, lighter as the ground rises: data blue up to 2500 m, neutral
 * above, so that line reads at a glance. Cool and neutral colours only.
 */
export const altitud = [
  blau[950],
  blau[900],
  blau[800],
  blau[700],
  blau[600],
  grafit[400],
  grafit[300],
  grafit[200],
  grafit[50],
] as const

/**
 * The drawn winter map (spec 019): snow from its shade to its brightest, bare rock, forest and
 * water. Cool and neutral colours only, so that nothing drawn reads as slope or avalanche data
 * (constitution II).
 */
export const hivern = {
  ombra: '#7692BA',
  neu: '#F7FAFD',
  roca: '#4C5058',
  bosc: '#26343A',
  aigua: '#C4D4E2',
} as const

/**
 * The EAWS European avalanche danger scale, for the avalanche view only, always with the number
 * and the word. Green for level 1 is the one exception to "no green" (spec 007).
 * https://www.avalanches.org/wp-content/uploads/2022/09/European_Avalanche_Danger_Scale-EAWS.pdf
 */
export const perill = {
  1: '#CCFF66',
  2: '#FFFF00',
  3: '#FF9900',
  4: '#FF0000',
  /** Level 5 shares the red of level 4 and is chequered with black. */
  5: '#FF0000',
  negre: '#000000',
} as const

export const color = {
  nit: grafit[950],
  neu: grafit[50],
  boira: grafit[100],
  grafit: grafit[700],
  dades: blau[400],
  dadesClar: blau[600],
} as const

/** For motion that code writes itself; CSS has it as --ubac-ease. */
export const motion = {
  ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
} as const
