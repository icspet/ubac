import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forget, recall, remember, sharedFor, sharedWhileRunning } from './recent'

describe('remember', () => {
  it('drops the one unused for longest', () => {
    const kept = new Map<string, number>()
    remember(kept, 'a', 1, 2)
    remember(kept, 'b', 2, 2)
    expect(recall(kept, 'a')).toBe(1)
    remember(kept, 'c', 3, 2)
    expect([...kept.keys()]).toEqual(['a', 'c'])
    expect(recall(kept, 'b')).toBeUndefined()
  })

  it('counts a key kept again once', () => {
    const kept = new Map([['a', 1]])
    remember(kept, 'a', 2, 1)
    expect([...kept]).toEqual([['a', 2]])
  })
})

describe('forget', () => {
  it('leaves a newer value of the same key', () => {
    const kept = new Map([['a', 2]])
    forget(kept, 'a', 1)
    expect(kept.get('a')).toBe(2)
    forget(kept, 'a', 2)
    expect(kept.size).toBe(0)
  })
})

describe('sharedFor', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('asks once for everyone, and again when the answer is old', async () => {
    const ask = vi.fn(async () => 'answer')
    const shared = sharedFor(1000, ask)
    expect(await Promise.all([shared(), shared()])).toEqual(['answer', 'answer'])
    vi.advanceTimersByTime(999)
    await shared()
    expect(ask).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    await shared()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('does not keep a failure', async () => {
    const ask = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('down'))
    ask.mockResolvedValue('answer')
    const shared = sharedFor(1000, ask)
    await expect(shared()).rejects.toThrow('down')
    expect(await shared()).toBe('answer')
  })
})

describe('sharedWhileRunning', () => {
  it('runs once for all who ask while it runs', async () => {
    const share = sharedWhileRunning<string>()
    const run = vi.fn(async () => {})
    await Promise.all([share('a', run), share('a', run), share('b', run)])
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('lets a failed run go, so that the next one tries again', async () => {
    const share = sharedWhileRunning<string>()
    const run = vi.fn(async () => {
      throw new Error('no')
    })
    const both = [share('a', run), share('a', run)]
    for (const one of both) await expect(one).rejects.toThrow('no')
    await expect(share('a', run)).rejects.toThrow('no')
    expect(run).toHaveBeenCalledTimes(2)
  })
})
