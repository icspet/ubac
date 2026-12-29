import { describe, expect, it, vi } from 'vitest'
import { createWinterLoader, WINTER_TILES_AT_ONCE, type WinterReads } from './load'

const signal = new AbortController().signal
const bytes = (value: number) => new Uint8Array([value]).buffer
const painted = bytes(9)

function loader(over: Partial<WinterReads> = {}) {
  const reads: WinterReads = {
    classes: {
      hasClassTile: vi.fn(async () => 'data' as const),
      getClassTile: vi.fn(async () => ({ coverage: 'data' as const, data: bytes(4) })),
    },
    holes: vi.fn(async () => []),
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

  it('hands over the parts of a coarse tile that have no data', async () => {
    const holes = [{ x: 0.5, y: 0, side: 0.5 }]
    const { reads, load } = loader({ holes: vi.fn(async () => holes) })
    await load('ubac-winter://12/2054/1510', signal)
    expect(vi.mocked(reads.draw).mock.calls[0]?.[0].holes).toEqual(holes)
  })

  it('hands over the forest of the tile', async () => {
    const { reads, load } = loader()
    await load('ubac-winter://14/8222/6049', signal)
    const [job] = vi.mocked(reads.draw).mock.calls[0] ?? []
    expect(job?.forest).toEqual(bytes(6))
  })

  it.each([12, 14])('reads the relief while the forest is still on its way (z%i)', async (z) => {
    const forest = { read: vi.fn(() => new Promise<ArrayBuffer | null>(() => {})) }
    const { reads, load } = loader({ forest })
    void load(`ubac-winter://${z}/8222/6049`, signal)
    await new Promise((resolve) => setTimeout(resolve))
    expect(reads.relief).toHaveBeenCalled()
  })

  /** Reads of the relief that end only when they are aborted. */
  const never = () => {
    const signals: AbortSignal[] = []
    const relief = vi.fn((_: unknown, abort: AbortSignal) => {
      signals.push(abort)
      return new Promise<null>((_, reject) =>
        abort.addEventListener('abort', () => reject(abort.reason)),
      )
    })
    return { relief, signals }
  }

  it('stops the other relief reads of the tile when one fails', async () => {
    const { relief, signals } = never()
    relief.mockRejectedValueOnce(new Error('503'))
    const { load } = loader({ relief })
    await expect(load('ubac-winter://15/32888/24196', signal)).rejects.toThrow('503')
    expect(signals.length).toBeGreaterThan(4)
    expect(signals.every((s) => s.aborted)).toBe(true)
  })

  it.each([
    ['there is none', null],
    ['it cannot be read', new Error('503')],
  ])('stops the relief reads of the tile when of the forest %s', async (_, answer) => {
    const { relief, signals } = never()
    let settle = () => {}
    const forest = {
      read: vi.fn(
        () =>
          new Promise<null>((resolve, reject) => {
            settle = () => (answer ? reject(answer) : resolve(null))
          }),
      ),
    }
    const { reads, load } = loader({ forest, relief })
    const tileRead = load('ubac-winter://14/8222/6049', signal)
    await new Promise((resolve) => setTimeout(resolve))
    expect(signals.length).toBeGreaterThan(0)
    settle()
    if (answer) await expect(tileRead).rejects.toThrow('503')
    else expect((await tileRead).byteLength).toBe(0)
    expect(signals.every((s) => s.aborted)).toBe(true)
    expect(reads.draw).not.toHaveBeenCalled()
  })

  it.each([12, 14])('is clear where there is no forest data (z%i)', async (z) => {
    const { reads, load } = loader({ forest: { read: vi.fn(async () => null) } })
    expect((await load(`ubac-winter://${z}/1/1`, signal)).byteLength).toBe(0)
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

/** A drawing that ends when the test says, the oldest first, or when its tile is aborted. */
function held() {
  const ends: (() => void)[] = []
  const draw = vi.fn(
    (_: unknown, abort: AbortSignal) =>
      new Promise<ArrayBuffer>((resolve, reject) => {
        const end = () => resolve(painted)
        ends.push(end)
        abort.addEventListener('abort', () => {
          ends.splice(ends.indexOf(end), 1)
          reject(abort.reason)
        })
      }),
  )
  return { draw, end: () => ends.shift()?.() }
}
const settled = () => new Promise((resolve) => setTimeout(resolve))
const url = (x: number) => `ubac-winter://13/${x}/6049`
const N = WINTER_TILES_AT_ONCE
/** The tile itself and its four sides. */
const PICTURES = 5

describe('many winter tiles at once', () => {
  it('are read a few at a time, and nothing is read for those that wait', async () => {
    const { draw, end } = held()
    const { reads, load } = loader({ draw })
    const all = Array.from({ length: 16 }, (_, i) => load(url(8000 + 3 * i), signal))
    await settled()
    // Each keeps its place until its picture is back.
    expect(reads.relief).toHaveBeenCalledTimes(PICTURES * N)
    for (let i = 0; i < 16; i++) {
      end()
      await settled()
      expect(reads.relief).toHaveBeenCalledTimes(PICTURES * Math.min(16, N + i + 1))
    }
    expect(await Promise.all(all)).toHaveLength(16)
  })

  it('let one that is aborted while it waits leave at once, with nothing read for it', async () => {
    const { draw, end } = held()
    const { reads, load } = loader({ draw })
    const gone = new AbortController()
    const first = Array.from({ length: N }, (_, i) => load(url(8000 + 3 * i), signal))
    const left = load(url(9000), gone.signal)
    const next = load(url(9003), signal)
    gone.abort()
    await expect(left).rejects.toThrow('abort')
    end()
    await settled()
    expect(vi.mocked(reads.relief).mock.calls.map(([t]) => t.x)).toContain(9003)
    expect(vi.mocked(reads.relief).mock.calls.map(([t]) => t.x)).not.toContain(9000)
    for (let i = 0; i < N; i++) end()
    await Promise.all([...first, next])
  })

  it('give the place of one that is aborted while it is read to the next at once', async () => {
    const { draw, end } = held()
    const { reads, load } = loader({ draw })
    const gone = new AbortController()
    const left = load(url(9000), gone.signal)
    const rest = Array.from({ length: N }, (_, i) => load(url(8000 + 3 * i), signal))
    await settled()
    expect(reads.relief).toHaveBeenCalledTimes(PICTURES * N)
    gone.abort()
    await expect(left).rejects.toThrow('abort')
    await settled()
    expect(reads.relief).toHaveBeenCalledTimes(PICTURES * (N + 1))
    for (let i = 0; i < N; i++) end()
    await Promise.all(rest)
  })

  it('lose none that waits when one is aborted after its turn came', async () => {
    const { draw, end } = held()
    const { load } = loader({ draw })
    const gone = new AbortController()
    const first = Array.from({ length: N }, (_, i) => load(url(8000 + 3 * i), signal))
    const left = load(url(9000), gone.signal)
    const waiting = [load(url(9003), signal), load(url(9006), signal)]
    await settled()
    end()
    await settled()
    gone.abort()
    await expect(left).rejects.toThrow('abort')
    for (let i = 0; i < N + 2; i++) {
      end()
      await settled()
    }
    expect(draw).toHaveBeenCalledTimes(N + 3)
    await Promise.all([...first, ...waiting])
  })

  it('leave every place free once all have ended, also those that failed', async () => {
    const { draw, end } = held()
    for (let i = 0; i < N; i++) draw.mockRejectedValueOnce(new Error('broken picture'))
    const { reads, load } = loader({ draw })
    const batch = (from: number, size: number) =>
      Promise.allSettled(Array.from({ length: size }, (_, i) => load(url(from + 3 * i), signal)))
    const ended = await batch(8000, N)
    expect(ended.every((result) => result.status === 'rejected')).toBe(true)
    vi.mocked(reads.relief).mockClear()
    const again = batch(9000, N + 1)
    await settled()
    expect(reads.relief).toHaveBeenCalledTimes(PICTURES * N)
    for (let i = 0; i < N + 1; i++) {
      end()
      await settled()
    }
    expect((await again).every((result) => result.status === 'fulfilled')).toBe(true)
  })
})
