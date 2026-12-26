import { describe, expect, it } from 'vitest'
import { mp4Parts, type VideoTrack } from './mp4'

const track: VideoTrack = {
  width: 1080,
  height: 1920,
  fps: 30,
  description: Uint8Array.of(1, 100, 0, 40),
  frames: [
    { data: Uint8Array.of(1, 2, 3), key: true },
    { data: Uint8Array.of(4, 5), key: false },
    { data: Uint8Array.of(6, 7, 8, 9), key: true },
  ],
}

const file = async (of: VideoTrack) => new DataView(await new Blob(mp4Parts(of)).arrayBuffer())

const NESTED = new Set(['moov', 'trak', 'mdia', 'minf', 'dinf', 'stbl'])

/** Where the content of each box starts and ends, by its name. Throws when the sizes do not add up. */
function boxes(
  view: DataView,
  from = 0,
  to = view.byteLength,
  found = new Map<string, number[]>(),
) {
  let at = from
  while (at < to) {
    const size = view.getUint32(at)
    const name = String.fromCharCode(...new Uint8Array(view.buffer, at + 4, 4))
    if (size < 8 || at + size > to) throw new Error(`Box ${name} does not fit`)
    found.set(name, [at + 8, at + size])
    if (NESTED.has(name)) boxes(view, at + 8, at + size, found)
    at += size
  }
  return found
}

const numbers = (view: DataView, [from, to]: number[] = []) => {
  const out: number[] = []
  for (let at = from ?? 0; at < (to ?? 0); at += 4) out.push(view.getUint32(at))
  return out
}

describe('mp4Parts', () => {
  it('has the index before the frames, and says where they start', async () => {
    const view = await file(track)
    const found = boxes(view)
    const [start, end] = found.get('mdat') as [number, number]
    expect(numbers(view, found.get('stco'))).toEqual([0, 1, start])
    expect([...new Uint8Array(view.buffer, start, end - start)]).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ])
    expect(found.get('moov')?.[0]).toBeLessThan(start)
  })

  it('says the size of each frame, which ones stand alone and how long they last', async () => {
    const view = await file(track)
    const found = boxes(view)
    expect(numbers(view, found.get('stsz'))).toEqual([0, 0, 3, 3, 2, 4])
    expect(numbers(view, found.get('stss'))).toEqual([0, 2, 1, 3])
    expect(numbers(view, found.get('stts'))).toEqual([0, 1, 3, 1])
    expect(numbers(view, found.get('mvhd')).slice(3, 5)).toEqual([30, 3])
  })

  it('says the size of the picture', async () => {
    const view = await file(track)
    expect(numbers(view, boxes(view).get('tkhd')).slice(-2)).toEqual([1080 * 65536, 1920 * 65536])
  })

  it('refuses a video that cannot be decoded from its start', () => {
    expect(() => mp4Parts({ ...track, frames: [] })).toThrow('key frame')
    expect(() => mp4Parts({ ...track, frames: track.frames.slice(1) })).toThrow('key frame')
  })
})
