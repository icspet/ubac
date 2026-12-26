import { expect, test } from 'vitest'
import { mapScale, metresPerPixel } from './scale'

const LAT = 42.63

test('a pixel measures what the web mercator map says', () => {
  expect(metresPerPixel(0, 0)).toBeCloseTo(78271.5, 0)
  expect(metresPerPixel(13, 60)).toBeCloseTo(metresPerPixel(13, 0) / 2, 6)
})

test('the bar is as long as the distance it names, and fits', () => {
  for (let zoom = 5; zoom <= 20; zoom += 0.01) {
    const { metres, width } = mapScale(zoom, LAT, 120)
    expect(width * metresPerPixel(zoom, LAT)).toBeCloseTo(metres, 6)
    expect(width).toBeLessThanOrEqual(120)
    expect(width).toBeGreaterThanOrEqual(60 - 1e-9)
  }
})

test('the bar grows with the zoom until a shorter distance fits', () => {
  const a = mapScale(12, LAT, 120)
  const b = mapScale(12.05, LAT, 120)
  expect(b.metres).toBe(a.metres)
  expect(b.width / a.width).toBeCloseTo(2 ** 0.05, 6)
  expect(mapScale(14, LAT, 120).metres).toBeLessThan(a.metres)
})

test('kilometres from one on, metres under it', () => {
  const seen = new Map<number, string>()
  for (let zoom = 5; zoom <= 18; zoom += 0.05) {
    const { metres, unit, half, full } = mapScale(zoom, LAT, 120)
    seen.set(metres, `${unit} ${half} ${full}`)
  }
  expect(seen.get(5000)).toBe('km 2.5 5')
  expect(seen.get(1000)).toBe('km 0.5 1')
  expect(seen.get(500)).toBe('m 250 500')
  expect(seen.get(3000)).toBe('km 1.5 3')
})
