import { describe, expect, it } from 'vitest'
import { ARCHIVE_MAX_BYTES, oversizeWarnings } from './archive-size'

describe('oversizeWarnings', () => {
  it('holds the limit of SC-010: 512,000,000 bytes', () => {
    expect(ARCHIVE_MAX_BYTES).toBe(512_000_000)
  })

  it('says nothing for an archive at the limit or under it', () => {
    expect(
      oversizeWarnings([
        { file: 'a.pmtiles', bytes: ARCHIVE_MAX_BYTES },
        { file: 'b.pmtiles', bytes: 1 },
      ]),
    ).toEqual([])
  })

  it('names each archive over the limit, with its size and the limit', () => {
    expect(
      oversizeWarnings([
        { file: 'slope-6-33-22.pmtiles', bytes: 543_185_491 },
        { file: 'slope-6-33-23.pmtiles', bytes: 119_007_971 },
        { file: 'slope-6-34-22.pmtiles', bytes: ARCHIVE_MAX_BYTES + 1 },
      ]),
    ).toEqual([
      'Warning: slope-6-33-22.pmtiles is 543.2 MB (543,185,491 bytes), over the limit of 512 MB per archive (SC-010).',
      'Warning: slope-6-34-22.pmtiles is 512.0 MB (512,000,001 bytes), over the limit of 512 MB per archive (SC-010).',
    ])
  })
})
