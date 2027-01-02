import { type MapViewId, mapViews } from '@ubac/map-engine'
import { createContext, useContext } from 'react'
import { LINE_WARNING } from './filterNote'
import { Icon } from './Icon'
import { Segmented } from './Segmented'

export type SheetTab = 'view' | 'line' | 'places'

/** Which tab of the panel is on screen, and null on a screen too low to have them. */
export const SheetTabContext = createContext<{
  tab: SheetTab | null
  /** Whether there is a line on the map. */
  line: boolean
  /** Where the sheet of another tab says what the view says of itself. */
  slot: HTMLElement | null
  setSlot: (slot: HTMLElement | null) => void
  /** See `LineButtons`. */
  lineButtons: HTMLElement | null
}>({ tab: null, line: false, slot: null, setSlot: () => {}, lineButtons: null })

/** Said wherever a line is on the map and its own sheet is not there to say it (constitution I). */
export function LineWarning() {
  const { tab, line } = useContext(SheetTabContext)
  return tab && line && <p className="legend__note line-warning">{LINE_WARNING}</p>
}

interface Props {
  view: MapViewId
  tab: SheetTab
  onTab: (tab: SheetTab) => void
}

/** The row at the foot of the screen: on a phone, over the sheet at any height (spec 022). */
export function SheetTabs({ view, tab, onTab }: Props) {
  return (
    <div className="sheet-tabs">
      <Segmented
        legend="Panel"
        name="sheet-tab"
        className="sheet-tabs__list"
        value={tab}
        onChange={onTab}
        options={[
          {
            id: 'view',
            label: (
              <>
                <Icon name={view} />
                {mapViews.find(({ id }) => id === view)?.label}
              </>
            ),
          },
          {
            id: 'line',
            label: (
              <>
                <Icon name="gpx" />
                Line
              </>
            ),
          },
          {
            id: 'places',
            label: (
              <>
                <Icon name="star" filled />
                Places
              </>
            ),
          },
        ]}
      />
    </div>
  )
}
