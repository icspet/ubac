// How much of the ground today's map paints steep would be painted gentler by each option.
import { chromium } from '@playwright/test'
const b = await chromium.launch({ channel: 'chromium' })
const page = await b.newPage()
await page.goto('http://localhost:5175/proto/detail.html?bare&slope=off')
await page.waitForFunction(() => window.api)
const tiles = { aneto: [0.6575, 42.6335], midi: [6.8875, 45.8825], rosses: [7.309, 46.0665] }
for (const [name, [lon, lat]] of Object.entries(tiles)) {
  const r = await page.evaluate(async ([lon, lat]) => {
    const n = 2 ** 13, x = Math.floor(((lon + 180) / 360) * n), rad = (lat * Math.PI) / 180
    const y = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)
    const cls = (d) => (d >= 45 ? 4 : d >= 40 ? 3 : d >= 35 ? 2 : d >= 30 ? 1 : 0)
    const S = 516, base = await window.api.slope(13, x, y)
    const at = (i, j) => base[(j + 2) * S + i + 2]
    const out = {}
    const count = async (label, value) => {
      const now = [0, 0, 0, 0, 0], got = [0, 0, 0, 0, 0]; let lower = 0, lower45 = 0, higher = 0, steep = 0, total = 0
      for (let j = 0; j < 2048; j += 3) for (let i = 0; i < 2048; i += 3) {
        const a = cls(at(i >> 2, j >> 2)), c = cls(value(i, j)); now[a]++; got[c]++; total++
        if (a) { steep++; if (c < a) lower++ } if (a === 4 && c < 4) lower45++; if (c > a) higher++
      }
      const pc = (v, t) => +((v / t) * 100).toFixed(1)
      out[label] = { over30: pc(total - got[0], total), over45: pc(got[4], total), lowerOfPainted: pc(lower, steep), lowerOf45: pc(lower45, now[4]), higher: pc(higher, total) }
    }
    await count('now', (i, j) => at(i >> 2, j >> 2))
    const lerp = (i, j) => { const u = (i + .5) / 4 - .5, v = (j + .5) / 4 - .5, a = Math.floor(u), c = Math.floor(v), f = u - a, g = v - c
      return (at(a, c) * (1 - f) + at(a + 1, c) * f) * (1 - g) + (at(a, c + 1) * (1 - f) + at(a + 1, c + 1) * f) * g }
    await count('smooth', lerp)
    for (const z of [14, 15]) { const k = 2 ** (z - 13), t = []
      for (let q = 0; q < k * k; q++) t.push(await window.api.slope(z, x * k + (q % k), y * k + Math.floor(q / k)))
      await count(`z${z}`, (i, j) => { const px = i >> (15 - z), py = j >> (15 - z); return t[(py >> 9) * k + (px >> 9)][((py & 511) + 2) * S + (px & 511) + 2] }) }
    return { ...out, dem: window.stats.dem }
  }, [lon, lat])
  console.log(name, JSON.stringify(r.dem)); delete r.dem; console.table(r)
}
await b.close()
