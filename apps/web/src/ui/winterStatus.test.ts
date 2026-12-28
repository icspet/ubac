import { describe, expect, it } from 'vitest'
import { winterStatus } from './winterStatus'

describe('what the winter legend says', () => {
  it('says nothing over a region that is drawn or still coming', () => {
    for (const drawn of ['shown', 'loading'] as const) {
      expect(winterStatus(false, 'covered', drawn)).toMatchObject({ said: '', retry: false })
      expect(winterStatus(false, 'pending', drawn)).toMatchObject({ said: '', retry: false })
    }
  })

  it('tells far, outside and failed apart, and offers a retry for tiles that failed', () => {
    const far = winterStatus(false, 'zoomed-out', 'shown')
    const outside = winterStatus(false, 'outside', 'shown')
    const failed = winterStatus(false, 'covered', 'incomplete')
    expect(far).toMatchObject({ said: 'Zoom in to see the winter drawing', retry: false })
    expect(outside.retry).toBe(false)
    expect(failed.retry).toBe(true)
    // True outside the region and where its forest archive is missing.
    expect(outside.said).toBe('Not drawn where slope or forest data is missing.')
    expect(new Set([far.said, outside.said, failed.said]).size).toBe(3)
  })

  it('says a failure before the edge of the region, and nothing of tiles when far', () => {
    expect(winterStatus(false, 'outside', 'incomplete').retry).toBe(true)
    expect(winterStatus(false, 'zoomed-out', 'incomplete').retry).toBe(false)
  })

  it('says when the view could not be loaded at all', () => {
    expect(winterStatus(true, 'covered', 'loading')).toEqual({
      said: 'Cannot draw the winter map.',
      retry: false,
      state: 'shown',
    })
  })

  it('does not call the drawing complete when it cannot tell where it is drawn', () => {
    expect(winterStatus(false, 'unknown', 'shown').state).toBe('incomplete')
    expect(winterStatus(false, 'unknown', 'loading').state).toBe('loading')
    expect(winterStatus(false, 'covered', 'shown').state).toBe('shown')
    // Too far out there is nothing to draw.
    expect(winterStatus(false, 'zoomed-out', 'loading').state).toBe('shown')
  })
})
