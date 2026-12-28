import type { ColourState } from '@ubac/map-engine'
import type { LegendCoverage } from './useSlopeCoverage'

/**
 * What the winter legend says of the ground in view, and whether it offers to try again. Too far,
 * outside the region and failed never read alike (spec 019, FR-005). `broken`: the code of the
 * view did not load. `state` is what the words beside the title say: with the index of an archive
 * unread, what is drawn is not known to be all there is.
 */
export function winterStatus(broken: boolean, coverage: LegendCoverage, drawn: ColourState) {
  const failed = !broken && coverage !== 'zoomed-out' && drawn === 'incomplete'
  const said = broken
    ? 'Cannot draw the winter map.'
    : coverage === 'zoomed-out'
      ? 'Zoom in to see the winter drawing'
      : failed
        ? 'Part of the winter map did not load.'
        : coverage === 'outside'
          ? 'Not drawn where slope or forest data is missing.'
          : ''
  const unread = coverage === 'unknown' && drawn === 'shown'
  const state: ColourState =
    broken || coverage === 'zoomed-out' ? 'shown' : unread ? 'incomplete' : drawn
  return { said, retry: failed, state }
}
