/**
 * Every icon of the app, drawn once (#265). One set: a 24-unit grid cut to the middle 20, so that
 * a unit is a pixel, with one stroke and round ends. What can be selected or active also has a
 * filled drawing with the same outline, so that nothing moves when one takes the other's place.
 * The compass and the aspect roses are instruments, not icons.
 */
export const ICON_SIZE = 20
export const ICON_STROKE = 1.75
export const ICON_VIEW_BOX = '2 2 20 20'

export interface Drawing {
  /** Stroked. */
  line: string
  /** `solid` is filled and stroked, so it ends where the line drawing does; `stroke` stays open. */
  filled?: { solid: string; stroke?: string }
}

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`

const solid = (d: string) => ({ line: d, filled: { solid: d } })

/** A line with round things on it: filled, the round things are. */
const nodes = (stroke: string, dots: string) => ({
  line: stroke + dots,
  filled: { solid: dots, stroke },
})

export const icons = {
  // Map views: two summits, contour bands, a ramp with its angle, a slide, sliders.
  relief: solid('M3 19 9 7l4 8 2.5-4L21 19Z'),
  elevation: {
    line: 'M3 19.5 12 4.5l9 15ZM7.8 11.5h8.4M5.4 15.5h13.2',
    filled: {
      solid: 'M12 4.5 15.3 10H8.7ZM6.75 13.25h10.5l.45.75H6.3ZM4.35 17.25h15.3L21 19.5H3Z',
    },
  },
  slope: {
    line: 'M3.5 19.5 20.5 4.5v15ZM10.5 19.5a7 7 0 0 0-1.75-4.6',
    filled: { solid: 'M3.5 19.5 20.5 4.5v15Z' },
  },
  avalanche: solid(`M3 10.5 20 20.5H3Z${circle(9, 6.5, 2.5)}${circle(17, 10.5, 3)}`),
  // A picture of a ridge; filled, the ground in it is.
  aerial: {
    line: 'M3.5 5h17v14h-17ZM3.5 17 9 11l4 4.5 2.5-2.5 5 5',
    filled: {
      solid: 'M3.5 17 9 11l4 4.5 2.5-2.5 5 5v1h-17Z',
      stroke: 'M3.5 17V5h17v13',
    },
  },
  // A snow crystal; filled, its heart is.
  winter: nodes(
    'M12 3.5v17M4.6 7.75l14.8 8.5M4.6 16.25l14.8-8.5M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5',
    circle(12, 12, 3),
  ),
  // A snow stake with its marks, in the snow; filled, the snow is.
  stations: {
    line: 'M12 3.5V17M12 5.5h4M12 9h2.5M12 12.5h4M3.5 20c2-2.5 5-3 8.5-3s6.5.5 8.5 3Z',
    filled: {
      solid: 'M3.5 20c2-2.5 5-3 8.5-3s6.5.5 8.5 3Z',
      stroke: 'M12 3.5V17M12 5.5h4M12 9h2.5M12 12.5h4',
    },
  },
  // Filled, the disc is.
  sun: nodes(
    'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
    circle(12, 12, 4),
  ),
  filter: nodes('M4 7.5h8M18 7.5h2M4 16.5h2M12 16.5h8', circle(15, 7.5, 3) + circle(9, 16.5, 3)),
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

/** A line drawing as a CSS image, for the one button that is not ours to fill: the map credit's. */
export function iconUrl(name: IconName): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ICON_VIEW_BOX}" fill="none" stroke="black" stroke-width="${ICON_STROKE}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name].line}"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
