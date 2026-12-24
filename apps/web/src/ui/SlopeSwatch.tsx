import type { SlopeClass } from '@ubac/map-engine/slope-class'

/** The colour of a slope class. Always beside its figures, so colour is never the only sign. */
export function SlopeSwatch({ cls }: { cls: SlopeClass }) {
  return (
    <span
      className="legend__swatch"
      aria-hidden="true"
      style={{ background: `var(--ubac-risc-${cls})` }}
    />
  )
}
