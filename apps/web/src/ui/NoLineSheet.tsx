import type { Map as MapLibreMap } from 'maplibre-gl'
import { ROOMY } from '../media'
import { useMedia } from './useMedia'
import { ViewSheet } from './ViewSheet'

/** The tab of the line with no line on the map yet. */
export const NoLineSheet = ({ map }: { map: MapLibreMap | null }) => (
  <ViewSheet
    map={map}
    tab="line"
    view="line"
    label="Line"
    title="Line"
    peek={
      <p className="legend__note">
        Open a GPX file or draw a line{useMedia(ROOMY) ? '' : ', with the buttons at the top,'} to
        see its figures and charts.
      </p>
    }
  >
    {null}
  </ViewSheet>
)
