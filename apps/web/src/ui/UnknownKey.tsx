import { type MapViewId, UNKNOWN_COLOUR, type UnknownState } from '@ubac/map-engine'

export const UnknownSwatch = () => (
  <span className="legend__swatch" style={{ background: UNKNOWN_COLOUR }} />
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

const hasGap = ({ gaps }: UnknownState) => gaps === 'part' || gaps === 'all'

/** Whether there is grey to speak of. */
export const showsGrey = (unknown: UnknownState) => hasGap(unknown) || unknown.failed

/** What the grey on the screen is, where the legend that says it is covered. */
export function UnknownNote({ view, unknown }: { view: MapViewId; unknown: UnknownState }) {
  if (!showsGrey(unknown)) return null
  const gap = hasGap(unknown)
  const data = view === 'winter' ? 'slope or forest data' : 'slope data'
  return (
    <ul className="legend__list unknown-note">
      {gap && <UnknownKey>{`Grey ground has no ${data}.`}</UnknownKey>}
      {unknown.failed && <UnknownKey>Grey ground did not load.</UnknownKey>}
    </ul>
  )
}
