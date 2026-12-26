import { gradeEnds, type SlopeClass } from '@ubac/map-engine/slope-class'

const ENDS = gradeEnds()
/** From the colour a class starts with to the one it ends with, as on the map. */
const graded = (cls: SlopeClass) =>
  `linear-gradient(90deg, ${ENDS[cls].map(([r, g, b]) => `rgb(${r} ${g} ${b})`).join(', ')})`

/** The colour of a slope class. Always beside its figures, so colour is never the only sign. */
export function SlopeSwatch({ cls }: { cls: SlopeClass }) {
  return (
    <span
      className="legend__swatch"
      data-class={cls}
      aria-hidden="true"
      style={{ background: graded(cls) }}
    />
  )
}
