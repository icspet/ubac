import type { ColourState, UnknownState } from '@ubac/map-engine'

/**
 * What the winter legend says of the ground in view, and whether it offers to try again. Too far,
 * outside the region and failed never read alike (spec 019, FR-005); a gap and a failed read are
 * both said (spec 021). `broken`: the code of the view did not load. `state` is what the words
 * beside the title say: with part of the view unread, what is drawn is not all there is.
 */
export function winterStatus(
  broken: boolean,
  { zoomedOut, gaps, failed: unread }: UnknownState,
  drawn: ColourState,
) {
  const failed = !broken && !zoomedOut && (drawn === 'incomplete' || (unread && drawn === 'shown'))
  const gap = gaps === 'part' || gaps === 'all'
  const said = broken
    ? 'Cannot draw the winter map.'
    : zoomedOut
      ? 'Zoom in to see the winter drawing'
      : [
          failed && 'Part of the winter map did not load.',
          gap && 'Not drawn where slope or forest data is missing.',
        ]
          .filter(Boolean)
          .join(' ')
  const state: ColourState = broken || zoomedOut ? 'shown' : failed ? 'incomplete' : drawn
  return { said, retry: failed, state }
}
