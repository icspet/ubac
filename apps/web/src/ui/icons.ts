/**
 * Every icon of the app, drawn once (#265). One set: a 24-unit grid cut to the middle 20, so that
 * a unit is a pixel, with round ends. The map views are full shapes (#518), always drawn the same.
 * The rest are one stroke, and what can be selected or active also has a filled drawing with the
 * same outline, so that nothing moves when one takes the other's place.
 * The compass and the aspect roses are instruments, not icons.
 */
export const ICON_GRID = 24
export const ICON_SIZE = 20
export const ICON_STROKE = 1.75
export const ICON_VIEW_BOX = '2 2 20 20'
/** How wide a cut is: under this it closes at 20 px. */
export const ICON_CUT = 1.8

export interface LineDrawing {
  /** Stroked. */
  line: string
  /** `solid` is filled and stroked, so it ends where the line drawing does; `stroke` stays open. */
  filled?: { solid: string; stroke?: string }
}

/** A map view: `solid` is filled only, less what `cut` takes out of it; `stroke` goes over it. */
export interface FullDrawing {
  solid?: string
  cut?: string
  stroke?: string
  /** How wide `stroke` is, where the one of the set looks thin beside the full shapes. */
  width?: number
}

export type Drawing = LineDrawing | FullDrawing

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`

const solid = (d: string) => ({ line: d, filled: { solid: d } })

/** A line with round things on it: filled, the round things are. */
const nodes = (stroke: string, dots: string) => ({
  line: stroke + dots,
  filled: { solid: dots, stroke },
})

/** The same mark `n` times round the middle, from the top. */
const around = (n: number, mark: (angle: number) => string) =>
  Array.from({ length: n }, (_, i) => mark((i * 2 * Math.PI) / n)).join('')

const spot = (radius: number, angle: number) =>
  `${(12 + radius * Math.sin(angle)).toFixed(2)} ${(12 - radius * Math.cos(angle)).toFixed(2)}`

const STAR = 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.8l-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8Z'
const FUNNEL = 'M3.8 5h16.4L14 12.6V19.5l-4-2.2v-4.7Z'

export const icons = {
  // Map views. Two summits.
  relief: {
    solid:
      'M2.5 19 8.6 6.8a.9.9 0 0 1 1.6 0l2.5 4.9L9.1 19ZM11.2 19l4.3-8.4a.8.8 0 0 1 1.4 0L21.5 19Z',
  },
  // A summit in bands.
  elevation: { solid: 'M12 3.8 21.4 19.8H2.6Z', cut: 'M2 10.6h20M2 15.2h20' },
  // A ramp with its angle.
  slope: { solid: 'M3.4 19.6 20.6 4.6v15Z', cut: 'M12 20.5a9 9 0 0 0-2.6-6.9' },
  // A slide.
  avalanche: {
    solid: `M2.8 9 19.2 20H2.8Z${circle(9.8, 6.2, 2.5)}${circle(16.6, 9.9, 3.1)}${circle(20.2, 15.8, 1.6)}`,
  },
  // A picture of a ridge.
  aerial: {
    solid:
      'M5.8 4.5h12.4a2.3 2.3 0 0 1 2.3 2.3v10.4a2.3 2.3 0 0 1-2.3 2.3H5.8a2.3 2.3 0 0 1-2.3-2.3V6.8a2.3 2.3 0 0 1 2.3-2.3Z',
    cut: `M2.5 18 9 11.4l4.4 4.4 2.2-2.2 6 5.4${circle(15.8, 8.6, 0.6)}`,
  },
  // A snow crystal.
  winter: {
    stroke: around(
      6,
      (a) => `M12 12L${spot(8.6, a)}M${spot(7.6, a - 0.42)}L${spot(5, a)}L${spot(7.6, a + 0.42)}`,
    ),
    width: 1.9,
  },
  // A snow stake with its marks, in the snow.
  stations: {
    solid: 'M2.8 20.2c1.8-3.4 5-4.4 9.2-4.4s7.4 1 9.2 4.4Z',
    stroke: 'M12 4V16M12 5h4.4M12 8.7h2.7M12 12.4h4.4',
    width: 2.2,
  },
  sun: {
    solid: circle(12, 12, 4.6),
    stroke: around(8, (a) => `M${spot(7, a)}L${spot(9, a)}`),
    width: 2.3,
  },
  filter: { solid: FUNNEL, stroke: FUNNEL, width: 1.4 },
  // A leaf of a calendar, with its two rings.
  calendar: {
    line: 'M6.3 5.5h11.4a2.3 2.3 0 0 1 2.3 2.3v9.9a2.3 2.3 0 0 1-2.3 2.3H6.3A2.3 2.3 0 0 1 4 17.7V7.8a2.3 2.3 0 0 1 2.3-2.3ZM4 10.2h16M8.4 3.6v3.6M15.6 3.6v3.6',
  },
  // A slope running out onto flat ground.
  flat: solid('M3 6l7 10h11v3H3Z'),
  // Contour lines round a summit; filled, the summit is.
  contours: {
    line: 'M3.5 12.5c0-5 4-8.5 9-8.5s8 3 8 7.5-3.5 8.5-9 8.5-8-2.5-8-7.5ZM8 12.2c0-2.5 2-4.2 4.5-4.2s3.8 1.5 3.8 3.7-1.8 4.3-4.5 4.3S8 14.4 8 12.2Z',
    filled: {
      solid: 'M8 12.2c0-2.5 2-4.2 4.5-4.2s3.8 1.5 3.8 3.7-1.8 4.3-4.5 4.3S8 14.4 8 12.2Z',
      stroke: 'M3.5 12.5c0-5 4-8.5 9-8.5s8 3 8 7.5-3.5 8.5-9 8.5-8-2.5-8-7.5Z',
    },
  },
  // A pencil. Filled, the cap comes off the body, or the line between them would be lost.
  draw: {
    line: 'M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19ZM14 6.5 17.5 10',
    filled: {
      solid:
        'M4 20l1-4.5 7.75-7.75 3.5 3.5L8.5 19ZM15.25 5.25 16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3l-.75.75Z',
    },
  },
  gpx: nodes('M9 18h6a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6', circle(6, 18, 3) + circle(18, 6, 3)),
  // A signpost where paths part: filled, its two boards are.
  paths: {
    line: 'M12 3v18M12 5h6.5L21 7.5 18.5 10H12M12 12H5.5L3 14.5 5.5 17H12',
    filled: {
      solid: 'M12 5h6.5L21 7.5 18.5 10H12ZM12 12H5.5L3 14.5 5.5 17H12Z',
      stroke: 'M12 3v18',
    },
  },
  // A block of ground seen from above and aside: filled, its top is.
  tilt: {
    line: 'M12 4.5 21 10l-9 5.5L3 10ZM3 10v4l9 5.5 9-5.5v-4M12 15.5v4',
    filled: {
      solid: 'M12 4.5 21 10l-9 5.5L3 10Z',
      stroke: 'M3 10v4l9 5.5 9-5.5v-4M12 15.5v4',
    },
  },
  // The arrow of "where I am".
  location: solid('M20 4 4 10.5l7 2.5 2.5 7Z'),
  // Actions and the "i" are always line.
  search: { line: `${circle(10.5, 10.5, 6.5)}M15.2 15.2 20 20` },
  info: { line: `${circle(12, 12, 9)}M12 11v5.5M12 7.75v.01` },
  close: { line: 'M6 6l12 12M18 6 6 18' },
  back: { line: 'M15 5l-7 7 7 7' },
  chevron: { line: 'M6 9.5l6 6 6-6' },
  // An eye: the line as it is seen from its top. Filled, the pupil is.
  eye: nodes(
    'M3 12c2.5-4.3 5.5-6.5 9-6.5s6.5 2.2 9 6.5c-2.5 4.3-5.5 6.5-9 6.5S5.5 16.3 3 12Z',
    circle(12, 12, 3),
  ),
  video: { line: 'M3.5 6.5h11v11h-11ZM14.5 10.5l6-3.5v10l-6-3.5' },
  export: { line: 'M12 4v10.5M7.5 10l4.5 4.5 4.5-4.5M5 15v4.5h14V15' },
  undo: { line: 'M8.5 5 4 9.5 8.5 14M4 9.5h10a5.25 5.25 0 0 1 0 10.5h-3' },
  clear: { line: 'M4 6.5h16M9 6.5V4h6v2.5M6 6.5 7 20h10l1-13.5' },
  // A saved place.
  star: {
    line: STAR,
    filled: { solid: STAR },
  },
  done: { line: 'M4.5 12.5 10 18 19.5 6.5' },
  copy: { line: 'M9 9h10.5v10.5H9ZM15 4.5H4.5V15H6' },
  link: {
    line: 'M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7L12 17.7',
  },
  open: { line: 'M14 5h5v5M19 5l-8 8M17 13.5V19H5V7h5.5' },
  centre: { line: `${circle(12, 12, 5.5)}M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21` },
  plus: { line: 'M12 5v14M5 12h14' },
  minus: { line: 'M5 12h14' },
} satisfies Record<string, Drawing>

export type IconName = keyof typeof icons
type LineIcon = { [K in IconName]: (typeof icons)[K] extends LineDrawing ? K : never }[IconName]

/** A line drawing as a CSS image, for the one button that is not ours to fill: the map credit's. */
export function iconUrl(name: LineIcon): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ICON_VIEW_BOX}" fill="none" stroke="black" stroke-width="${ICON_STROKE}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name].line}"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
