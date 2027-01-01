import { type MapViewId, mapViews } from '@ubac/map-engine'
import { createContext, useContext } from 'react'
import { LINE_WARNING } from './filterNote'
import { Icon } from './Icon'
import { Segmented } from './Segmented'

export type SheetTab = 'view' | 'line'

/** Which sheet is at the foot of a phone while a line is on the map, and null with no line. */
export const SheetTabContext = createContext<{
  tab: SheetTab | null
  /** Where the sheet of the line says what the view says of itself. */
  slot: HTMLElement | null
  setSlot: (slot: HTMLElement | null) => void
}>({ tab: null, slot: null, setSlot: () => {} })

/** Said wherever a line is on the map and its own sheet is not there to say it (constitution I). */
export function LineWarning() {
  const { tab } = useContext(SheetTabContext)
  return tab && <p className="legend__note line-warning">{LINE_WARNING}</p>
}

interface Props {
  view: MapViewId
  tab: SheetTab
  onTab: (tab: SheetTab) => void
}

/** The row at the foot of a phone held upright, over the sheet at any height (spec 022). */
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
        ]}
      />
    </div>
  )
}
