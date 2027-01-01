import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RETRY_FIRST_MS, RETRY_LAST_MS } from '../reveal/again'
import { SHADE, SUN } from '../sun/shade'
import type { SunReply, SunRequest } from '../sun/worker'
import type { JobPort } from '../worker-jobs'
import { createSunLayer, SUN_LAYERS, type SunState } from './sun-layer'

const NOON = new Date('2026-12-21T11:50:00Z')
const MIDNIGHT = new Date('2026-12-21T23:00:00Z')
const PLACE = [0.65, 42.6] as const

let online: (() => void) | undefined
beforeEach(() => {
  vi.stubGlobal('window', {
    addEventListener: (_: string, listener: () => void) => {
      online = listener
    },
    removeEventListener: () => {
      online = undefined
    },
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A map with no drawing, and a worker that answers sun by day and shade by night. */
function setup({ failure = false, absent = false, pitch = 0 } = {}) {
  const ground = { failure, absent, reads: 0 }
  const sources = new Map<string, { updateImage: ReturnType<typeof vi.fn>; setData: unknown }>()
  const layers = new Set(['slope'])
  const events = new Map<string, Set<() => void>>()
  const states: SunState[] = []
  const jobs: SunRequest[] = []
  const images: { close: ReturnType<typeof vi.fn> }[] = []
  let zoom = 12
  let broken = false
  let withMid = false
  const on = (name: string, handler: () => void) => {
    events.set(name, (events.get(name) ?? new Set()).add(handler))
  }
  const off = (name: string, handler: () => void) => events.get(name)?.delete(handler)
  const fire = (name: string) => {
    for (const handler of [...(events.get(name) ?? [])]) handler()
  }
  const map = {
    style: {},
    on,
    off,
    once: (name: string, handler: () => void) => {
      const once = () => {
        off(name, once)
        handler()
      }
      on(name, once)
    },
    getZoom: () => zoom,
    getCenter: () => ({ lng: PLACE[0], lat: PLACE[1] }),
    getContainer: () => ({ clientWidth: 800, clientHeight: 600 }),
    getPitch: () => pitch,
    getVerticalFieldOfView: () => 37,
    unproject: () => ({ lng: PLACE[0], lat: PLACE[1] }),
    getLayersOrder: () => ['slope', 'names'],
    getLayer: (id: string) => (layers.has(id) ? {} : undefined),
    addLayer: ({ id }: { id: string }) => layers.add(id),
    removeLayer: (id: string) => layers.delete(id),
    getSource: (id: string) => sources.get(id),
    addSource: (id: string) => sources.set(id, { updateImage: vi.fn(), setData: vi.fn() }),
    removeSource: (id: string) => sources.delete(id),
    setPaintProperty: vi.fn(),
  }
  const createWorker = () => {
    const port: JobPort<SunRequest, SunReply> = {
      onmessage: null,
      onerror: null,
      terminate: () => {},
      postMessage: (job) => {
        if (!('sun' in job)) return
        jobs.push(job)
        const { altitude } = job.sun
        queueMicrotask(() => {
          if (broken) return port.onerror?.({ message: 'test' })
          const shade = () => {
            const image = { close: vi.fn() }
            images.push(image)
            const cells = new Uint8Array(4 * 4 * 512 * 512).fill(altitude > 0 ? SUN : SHADE)
            return { cells, image: image as unknown as ImageBitmap }
          }
          if (job.ground) withMid = job.ground.mid !== undefined
          const mid = withMid ? { mid: shade() } : {}
          port.onmessage?.({ data: { id: job.id, data: { near: shade(), ...mid, far: shade() } } })
        })
      },
    }
    return port
  }
  const layer = createSunLayer(map as never, {
    getRelief: async () => {
      ground.reads++
      if (ground.absent) return undefined
      return {
        data: new ArrayBuffer(8),
        dataZoom: 12,
        ...(ground.failure && { failure: new Error('offline') }),
      }
    },
    at: NOON,
    onState: (state) => states.push(state),
    createWorker,
  })
  return {
    layer,
    ground,
    sources,
    images,
    jobs,
    fire,
    state: () => states.at(-1),
    light: () => layer.lightAt(...PLACE),
    zoomTo: (next: number) => {
      zoom = next
      fire('moveend')
    },
    breakWorker: (next: boolean) => {
      broken = next
    },
  }
}

const shown = (t: ReturnType<typeof setup>) =>
  vi.waitFor(() => expect(t.state()?.status).toBe('shown'))

describe('createSunLayer', () => {
  it('gives its pictures to the map on every change of the hour, one in each frame', async () => {
    const t = setup()
    await shown(t)
    const calls = () =>
      [SUN_LAYERS.near, SUN_LAYERS.mid, SUN_LAYERS.far].map(
        (id) => t.sources.get(id)?.updateImage.mock.calls.length,
      )
    expect(calls()).toEqual([1, 1, 1])
    t.layer.setTime(MIDNIGHT)
    await shown(t)
    expect(calls()).toEqual([2, 1, 1])
    t.fire('render')
    expect(calls()).toEqual([2, 2, 1])
    t.fire('render')
    expect(calls()).toEqual([2, 2, 2])
    // The terrain went with the first job only, and the pictures replaced are freed.
    expect(t.jobs.map((job) => 'ground' in job)).toEqual([true, false])
    expect(t.images.map(({ close }) => close.mock.calls.length)).toEqual([1, 1, 1, 0, 0, 0])
  })

  it('takes the middle picture away when the map goes out, and puts it back', async () => {
    const t = setup()
    await shown(t)
    t.zoomTo(11)
    await vi.waitFor(() => expect(t.jobs).toHaveLength(2))
    await shown(t)
    expect(t.sources.has(SUN_LAYERS.mid)).toBe(false)
    expect(t.images.map(({ close }) => close.mock.calls.length)).toEqual([1, 1, 1, 0, 0])
    t.zoomTo(12)
    await vi.waitFor(() => expect(t.jobs).toHaveLength(3))
    await shown(t)
    expect(t.sources.has(SUN_LAYERS.mid)).toBe(true)
  })

  it('shows and says nothing of the hour before when the worker fails', async () => {
    const t = setup()
    await shown(t)
    expect(t.light()).toBe('sun')
    const before = t.state()?.pictures
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    t.breakWorker(true)
    t.layer.setTime(MIDNIGHT)
    await vi.waitFor(() => expect(t.state()?.status).toBe('failed'))
    expect(t.light()).toBeUndefined()
    expect(t.state()?.pictures).not.toBe(before)
    expect([...t.sources.keys()]).toEqual([SUN_LAYERS.beyond])

    t.breakWorker(false)
    t.layer.retry()
    await shown(t)
    expect(t.light()).toBe('shade')
    expect(t.sources.size).toBe(4)
  })

  it('says that its answers change when the map goes far, and with the hour there', async () => {
    const t = setup()
    await shown(t)
    const near = t.state()?.pictures
    t.zoomTo(9)
    expect(t.state()).toMatchObject({ status: 'far' })
    expect(t.state()?.pictures).not.toBe(near)
    expect(t.light()).toBeUndefined()
    t.layer.setTime(MIDNIGHT)
    await vi.waitFor(() => expect(t.jobs).toHaveLength(2))
    t.zoomTo(12)
    await shown(t)
    expect(t.light()).toBe('shade')
    expect(t.state()?.pictures).not.toBe(near)
  })

  it('tells of coarser ground than there should be', async () => {
    const t = setup({ failure: true })
    await shown(t)
    expect(t.state()).toMatchObject({ missing: true, incomplete: true })
  })

  it('asks again by itself for terrain that failed, and shows it once read', async () => {
    vi.useFakeTimers()
    const t = setup({ failure: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(t.state()).toMatchObject({ status: 'shown', missing: true })
    const before = t.ground.reads
    const told = t.state()
    await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
    // Still out: asked for, with nothing computed again and nothing new on the screen.
    expect(t.ground.reads).toBe(2 * before)
    expect(t.jobs).toHaveLength(1)
    expect(t.state()).toBe(told)
    t.ground.failure = false
    await vi.advanceTimersByTimeAsync(2 * RETRY_FIRST_MS)
    expect(t.state()).toMatchObject({ status: 'shown', missing: false })
    expect(t.jobs).toHaveLength(2)
    const after = t.ground.reads
    await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
    expect(t.ground.reads).toBe(after)
  })

  it('asks at once when the connection is back', async () => {
    vi.useFakeTimers()
    const t = setup({ failure: true })
    await vi.advanceTimersByTimeAsync(0)
    t.ground.failure = false
    online?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(t.state()).toMatchObject({ status: 'shown', missing: false })
  })

  it('does not ask again for ground that has no elevation', async () => {
    vi.useFakeTimers()
    const t = setup({ absent: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(t.state()).toMatchObject({ missing: true })
    const before = t.ground.reads
    await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
    expect(t.ground.reads).toBe(before)
  })

  it('stops asking for ground that failed and turns out to have no elevation', async () => {
    vi.useFakeTimers()
    const t = setup({ failure: true })
    await vi.advanceTimersByTimeAsync(0)
    t.ground.absent = true
    await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
    expect(t.state()).toMatchObject({ status: 'shown', missing: true })
    const before = t.ground.reads
    await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
    expect(t.ground.reads).toBe(before)
  })

  it('asks for nothing once the view is left with ground still failing', async () => {
    vi.useFakeTimers()
    const t = setup({ failure: true })
    await vi.advanceTimersByTimeAsync(0)
    const before = t.ground.reads
    t.layer.destroy()
    await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
    expect(t.ground.reads).toBe(before)
  })

  it('waits while the map is far, and stops when the view is left', async () => {
    vi.useFakeTimers()
    const t = setup({ failure: true })
    await vi.advanceTimersByTimeAsync(0)
    const before = t.ground.reads
    t.zoomTo(5)
    await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
    expect(t.ground.reads).toBe(before)
    t.zoomTo(12)
    t.ground.failure = false
    await vi.advanceTimersByTimeAsync(2 * RETRY_FIRST_MS)
    expect(t.state()).toMatchObject({ status: 'shown', missing: false })
    t.layer.destroy()
    expect(online).toBeUndefined()
  })

  it('leaves nothing when it is left between two pictures of a new hour', async () => {
    const t = setup()
    await shown(t)
    t.layer.setTime(MIDNIGHT)
    await shown(t)
    t.layer.destroy()
    t.fire('render')
    t.fire('render')
    expect(t.sources.size).toBe(0)
    expect(t.images.map(({ close }) => close.mock.calls.length)).toEqual([1, 1, 1, 1, 1, 1])
  })

  it('leaves nothing on the map', async () => {
    const t = setup()
    await shown(t)
    t.layer.destroy()
    expect(t.sources.size).toBe(0)
  })
})
