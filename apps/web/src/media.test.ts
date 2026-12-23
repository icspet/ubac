import { afterEach, expect, test, vi } from 'vitest'
import { motionQuery } from './media'

afterEach(() => vi.unstubAllGlobals())

test('the motion query is asked anew at each call and handed over whole', () => {
  const matchMedia = vi.fn((media: string) => ({ media, matches: true }))
  vi.stubGlobal('window', { matchMedia })
  expect(motionQuery()).toMatchObject({ media: '(prefers-reduced-motion: reduce)', matches: true })
  motionQuery()
  expect(matchMedia).toHaveBeenCalledTimes(2)
})
