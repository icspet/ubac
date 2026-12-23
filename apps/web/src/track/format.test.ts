import { expect, test } from 'vitest'
import { formatDistance, formatKm } from './format'

test('a distance is in metres under a kilometre, then in kilometres', () => {
  expect(formatDistance(850.4)).toBe('850 m')
  expect(formatDistance(999.4)).toBe('999 m')
  expect(formatDistance(1000)).toBe('1.00 km')
  expect(formatDistance(4420)).toBe('4.42 km')
})

test('along a line the figure is always in kilometres', () => {
  expect(formatKm(0)).toBe('0.00 km')
  expect(formatKm(850)).toBe('0.85 km')
  expect(formatKm(4420)).toBe('4.42 km')
})
