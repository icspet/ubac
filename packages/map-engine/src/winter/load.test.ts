import { describe, expect, it, vi } from 'vitest'
import { createWinterLoader, type WinterReads } from './load'

const signal = new AbortController().signal
const bytes = (value: number) => new Uint8Array([value]).buffer
const painted = bytes(9)

function loader(over: Partial<WinterReads> = {}) {
  const reads: WinterReads = {
    classes: {
      hasClassTile: vi.fn(async () => 'data' as const),
      getClassTile: vi.fn(async () => ({ coverage: 'data' as const, data: bytes(4) })),
    },
    forest: { read: vi.fn(async () => bytes(6)) },
    relief: vi.fn(async () => ({ data: bytes(1) })),
    draw: vi.fn(async () => painted),
    ...over,
  }
  return { reads, load: createWinterLoader(reads) }
}

describe('a tile of the winter map', () => {
  it('is drawn from its relief and that of its four sides', async () => {
    const { reads, load } = loader()
    expect(await load('ubac-winter://14/8222/6049', signal)).toBe(painted)
    const calls = vi.mocked(reads.relief).mock.calls.filter(([t]) => t.z === 14)
    const asked = calls.map(([t]) => `${t.x}/${t.y}`)
    expect(asked.sort()).toEqual(
      ['8221/6049', '8222/6048', '8222/6049', '8222/6050', '8223/6049'].sort(),
    )
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(Object.keys(job?.sides ?? {}).sort()).toEqual(['east', 'north', 'south', 'west'])
    // From z13 up no classes are read: the relief says where the rock is.
    expect(job?.classes).toBeUndefined()
    expect(reads.classes.getClassTile).not.toHaveBeenCalled()
  })

  it('hands over the forest of the tile', async () => {
    const { reads, load } = loader()
    await load('ubac-winter://14/8222/6049', signal)
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(job?.forest).toEqual(bytes(6))
  })

  it.each([12, 14])('is clear where there is no forest data (z%i)', async (z) => {
    const { reads, load } = loader({ forest: { read: vi.fn(async () => null) } })
    expect((await load(`ubac-winter://${z}/1/1`, signal)).byteLength).toBe(0)
    expect(reads.relief).not.toHaveBeenCalled()
    expect(reads.draw).not.toHaveBeenCalled()
  })

  it('reads the z13 relief of the slope of the app over z13', async () => {
    const { reads, load } = loader()
    await load('ubac-winter://15/32888/24196', signal)
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(job?.base?.tile).toEqual({ z: 13, x: 8222, y: 6049 })
    const asked = vi.mocked(reads.relief).mock.calls.map(([t]) => `${t.z}/${t.x}/${t.y}`)
    expect(asked).toContain('13/8222/6049')
  })

  it.each([12, 13])('needs no other relief for it at z%i', async (z) => {
    const { reads, load } = loader()
    await load(`ubac-winter://${z}/100/100`, signal)
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(job?.base).toBeUndefined()
    expect(reads.relief).toHaveBeenCalledTimes(5)
  })

  it('is clear over z13 where the z13 relief is missing: the slope is not known', async () => {
    const { reads, load } = loader({
      relief: vi.fn(async (t) => (t.z === 13 ? null : { data: bytes(1) })),
    })
    expect((await load('ubac-winter://15/32888/24196', signal)).byteLength).toBe(0)
    expect(reads.draw).not.toHaveBeenCalled()
  })

  it('takes a copy of its slope classes under z13', async () => {
    const kept = bytes(4)
    const { reads, load } = loader({
      classes: {
        hasClassTile: vi.fn(async () => 'data' as const),
        getClassTile: vi.fn(async () => ({ coverage: 'data' as const, data: kept })),
      },
    })
    await load('ubac-winter://12/2055/1512', signal)
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(job?.classes).toEqual(kept)
    // The bytes are moved to the worker, and others may hold the same read.
    expect(job?.classes).not.toBe(kept)
  })

  it.each([12, 14])('is clear outside the region, with nothing read (z%i)', async (z) => {
    const { reads, load } = loader({
      classes: {
        hasClassTile: vi.fn(async () => 'no-data' as const),
        getClassTile: vi.fn(async () => ({ coverage: 'no-data' as const })),
      },
    })
    expect((await load(`ubac-winter://${z}/1/1`, signal)).byteLength).toBe(0)
    expect(reads.relief).not.toHaveBeenCalled()
    expect(reads.draw).not.toHaveBeenCalled()
  })

  it('is clear where there is no elevation', async () => {
    const { reads, load } = loader({ relief: vi.fn(async () => null) })
    expect((await load('ubac-winter://14/1/1', signal)).byteLength).toBe(0)
    expect(reads.draw).not.toHaveBeenCalled()
  })

  it('leaves out a side that does not exist', async () => {
    const { reads, load } = loader({
      relief: vi.fn(async (t) => (t.x === 8223 ? null : { data: bytes(1) })),
    })
    await load('ubac-winter://14/8222/6049', signal)
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(Object.keys(job?.sides ?? {}).sort()).toEqual(['north', 'south', 'west'])
  })

  it.each([
    ['the forest', { forest: { read: vi.fn(async () => Promise.reject(new Error('503'))) } }],
    ['the relief of a side', { relief: vi.fn(async () => Promise.reject(new Error('503'))) }],
    [
      'the slope classes',
      {
        classes: {
          hasClassTile: vi.fn(),
          getClassTile: vi.fn(async () => Promise.reject(new Error('503'))),
        },
      },
    ],
  ])('fails, never drawn in part, when %s cannot be read', async (_, over) => {
    const { reads, load } = loader(over as Partial<WinterReads>)
    await expect(load('ubac-winter://12/2055/1512', signal)).rejects.toThrow('503')
    expect(reads.draw).not.toHaveBeenCalled()
  })
})

/** A drawing that ends when the test says, one at a time. */
function held() {
  const ends: (() => void)[] = []
  const draw = vi.fn(() => new Promise<ArrayBuffer>((resolve) => ends.push(() => resolve(painted))))
  return { draw, end: () => ends.shift()?.() }
}
const settled = () => new Promise((resolve) => setTimeout(resolve))
const url = (x: number) => `ubac-winter://13/${x}/6049`

describe('many winter tiles at once', () => {
  it('are drawn one at a time, and nothing is read for those that wait', async () => {
    const { draw, end } = held()
    const { reads, load } = loader({ draw })
    const all = Array.from({ length: 16 }, (_, i) => load(url(8000 + 3 * i), signal))
    await settled()
    // The tile itself and its four sides, of the one in turn.
    expect(reads.relief).toHaveBeenCalledTimes(5)
    for (let i = 0; i < 16; i++) {
      await settled()
      end()
    }
    expect(await Promise.all(all)).toHaveLength(16)
    expect(reads.relief).toHaveBeenCalledTimes(80)
  })

  it('let one that is aborted leave at once, with nothing read for it', async () => {
    const { draw, end } = held()
    const { reads, load } = loader({ draw })
    const gone = new AbortController()
    const first = load(url(8000), signal)
    const second = load(url(8003), gone.signal)
    const third = load(url(8006), signal)
    gone.abort()
    await expect(second).rejects.toThrow('abort')
    await settled()
    end()
    await first
    await settled()
    end()
    await third
    expect(reads.relief).toHaveBeenCalledTimes(10)
    expect(vi.mocked(reads.relief).mock.calls.map(([t]) => t.x)).not.toContain(8003)
  })

  it('go on after one that failed', async () => {
    let calls = 0
    const { load } = loader({
      draw: vi.fn(async () => {
        if (calls++ === 0) throw new Error('broken picture')
        return painted
      }),
    })
    const [first, second] = await Promise.allSettled([
      load(url(8000), signal),
      load(url(8003), signal),
    ])
    expect(first?.status).toBe('rejected')
    expect(second?.status).toBe('fulfilled')
  })
})
