import type { MapViewId } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { ReactNode } from 'react'
import { PHONE_UPRIGHT } from '../media'
import { GreyKey } from './UnknownKey'
import { useMedia } from './useMedia'
import { ViewSheet } from './ViewSheet'

/** What a view says beside the map, by what each part is, whatever the screen. */
export interface ViewSlots {
  title: string
  /** The date of what is on the map, and what moves it. */
  aside?: ReactNode
  /** The date in words, where `aside` is more than that or there is none. */
  date?: string
  /** The words said while the view is on its way. */
  loading?: ReactNode
  /** What is not known or could not be read. */
  status?: ReactNode
  /** The colours and what they mean. */
  strip?: ReactNode
  /** The view paints the ground with no data grey: its sheet says so beside a line too. */
  grey?: boolean
  /** The safety sentence. */
  note?: ReactNode
  /** The crevasse warning. */
  warning?: ReactNode
  /** What changes what is on the map, besides `aside`. */
  controls?: ReactNode
  /** What is behind the "i". */
  details?: ReactNode
  /** Where the data comes from, as far as it is not in `details`. */
  source?: ReactNode
  links?: ReactNode
}

interface Props {
  map: MapLibreMap | null
  view: MapViewId
  label: string
  slots: ViewSlots
  /** How a computer lays the parts out, in its legend. */
  wide: (slots: ViewSlots) => ReactNode
  id?: string
  'data-card'?: boolean
  'data-coverage'?: string
  'data-source'?: string
}

/** The legend of a view: a box over the map on a computer, the sheet on a phone held upright. */
export function ViewPanel({ map, view, label, slots, wide, ...rest }: Props) {
  if (!useMedia(PHONE_UPRIGHT))
    return (
      <section className={`legend legend--${view} surface`} aria-label={label} {...rest}>
        {wide(slots)}
      </section>
    )
  return (
    <ViewSheet
      map={map}
      view={view}
      label={label}
      title={slots.title}
      controls={slots.controls}
      aside={
        <>
          {slots.aside}
          {slots.loading}
        </>
      }
      peek={
        <>
          {slots.status}
          <div className="view-sheet__strip">{slots.strip}</div>
          {slots.note}
          {slots.warning}
        </>
      }
      date={slots.date}
      said={
        <>
          {/* The spaces keep them apart where they run as one paragraph. */}
          {slots.loading} {slots.status} {slots.note} {slots.grey && <GreyKey />} {slots.warning}
        </>
      }
      {...rest}
    >
      {slots.details}
      {slots.source}
      {slots.links}
    </ViewSheet>
  )
}
