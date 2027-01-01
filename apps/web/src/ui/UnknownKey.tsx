import { UNKNOWN_COLOUR } from '@ubac/map-engine'

export const UnknownSwatch = () => (
  <span className="legend__swatch" style={{ background: UNKNOWN_COLOUR }} />
)

/** The same, in a line of text. */
export const GreyKey = ({ className = '' }: { className?: string }) => (
  <span className={`grey-key ${className}`}>
    <UnknownSwatch />
    No data
  </span>
)

/** The grey of the map, as each legend names it (spec 021, FR-005). */
export function UnknownKey({ children }: { children: string }) {
  return (
    <li className="legend__row unknown-key">
      <UnknownSwatch />
      <span className="legend__figure">{children}</span>
    </li>
  )
}
