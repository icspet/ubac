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
  50: '#ECF1FF',
  100: '#DAE3FF',
  200: '#BCCBFF',
  300: '#9AAFFF',
  400: '#7C93FF',
  500: '#657AEB',
  600: '#4B5BD7',
  700: '#3946B1',
  800: '#2A3388',
  900: '#1B2261',
  950: '#0F153F',
} as const

/** Slope classes. Warm colours are reserved for slope and avalanche data only. Provisional. */
export const risc = {
  30: '#F2D33B',
  35: '#F29A2E',
  40: '#E5482F',
  45: '#9B3FB5',
} as const

export const color = {
  nit: grafit[950],
  neu: grafit[50],
  boira: grafit[100],
  grafit: grafit[700],
  dades: blau[400],
  dadesClar: blau[600],
} as const
