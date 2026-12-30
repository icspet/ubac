import type { UnknownState } from '@ubac/map-engine'
import { describe, expect, it } from 'vitest'
import { winterStatus } from './winterStatus'

const ground = (over: Partial<UnknownState> = {}): UnknownState => ({
  zoomedOut: false,
  gaps: 'none',
  failed: false,
  ...over,
})
const covered = ground()
const pending = ground({ gaps: 'pending' })
const outside = ground({ gaps: 'part' })
const unread = ground({ failed: true })
const zoomedOut = ground({ zoomedOut: true })
const GAP = 'Not drawn where slope or forest data is missing.'
const FAILED = 'Part of the winter map did not load.'

describe('what the winter legend says', () => {
  it('says nothing over a region that is drawn or still coming', () => {
    for (const drawn of ['shown', 'loading'] as const) {
      expect(winterStatus(false, covered, drawn)).toMatchObject({ said: '', retry: false })
      expect(winterStatus(false, pending, drawn)).toMatchObject({ said: '', retry: false })
    }
  })

  it('tells far, outside and failed apart, and offers a retry for what failed', () => {
    const far = winterStatus(false, zoomedOut, 'shown')
    const gap = winterStatus(false, outside, 'shown')
    const failed = winterStatus(false, covered, 'incomplete')
    expect(far).toMatchObject({ said: 'Zoom in to see the winter drawing', retry: false })
    expect(gap).toMatchObject({ said: GAP, retry: false })
    expect(failed).toMatchObject({ said: FAILED, retry: true })
  })

  it('says a failure and a gap both, and nothing of either when far', () => {
    expect(winterStatus(false, outside, 'incomplete').said).toBe(`${FAILED} ${GAP}`)
    expect(winterStatus(false, zoomedOut, 'incomplete').retry).toBe(false)
  })

  it('says when the view could not be loaded at all', () => {
    expect(winterStatus(true, covered, 'loading')).toEqual({
      said: 'Cannot draw the winter map.',
      retry: false,
      state: 'shown',
    })
  })

  it('does not call the drawing complete when an archive could not be read', () => {
    expect(winterStatus(false, unread, 'shown')).toEqual({
      said: FAILED,
      retry: true,
      state: 'incomplete',
    })
    expect(winterStatus(false, unread, 'loading').state).toBe('loading')
    expect(winterStatus(false, covered, 'shown').state).toBe('shown')
    // Too far out there is nothing to draw.
    expect(winterStatus(false, zoomedOut, 'loading').state).toBe('shown')
  })
})
