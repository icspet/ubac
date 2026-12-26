import { beforeEach, describe, expect, it, vi } from 'vitest'

const protocol = vi.hoisted(() => ({ addProtocol: vi.fn(), removeProtocol: vi.fn() }))
vi.mock('maplibre-gl', () => protocol)
const worker = vi.hoisted(() => ({ draw: vi.fn(), stop: vi.fn() }))
vi.mock('../aerial/clip-worker', () => ({ clipClient: () => worker }))

const { sharePhoto } = await import('./aerial-layer')

describe('the photo of two maps', () => {
  beforeEach(() => vi.clearAllMocks())

  it('stays until the last map gives it back', () => {
    const [screen, video] = [sharePhoto(vi.fn()), sharePhoto(vi.fn())]
    expect(protocol.addProtocol).toHaveBeenCalledTimes(1)
    video()
    // Twice by mistake: it takes nothing from the other map.
    video()
    expect(protocol.removeProtocol).not.toHaveBeenCalled()
    expect(worker.stop).not.toHaveBeenCalled()
    screen()
    expect(protocol.removeProtocol).toHaveBeenCalledTimes(1)
    expect(worker.stop).toHaveBeenCalledTimes(1)
    sharePhoto(vi.fn())()
    expect(protocol.addProtocol).toHaveBeenCalledTimes(2)
  })
})
