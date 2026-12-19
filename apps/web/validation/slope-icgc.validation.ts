import { chromium } from '@playwright/test'
import { createPointReader, MAPTERHORN_PLANET, type PointReading } from '@ubac/map-engine'
import { expect, test } from 'vitest'
import { slopeClass } from '../../../packages/map-engine/src/slope/classify'
import { ICGC_DTM_URL, icgcFileVersion, openIcgc } from './icgc'
import { POINTS, SUPPLEMENTARY } from './points'
import { archiveDeps, rawDem } from './ubac'

const TOLERANCE_DEGREES = 3 // SC-002 of specs/001-capa-pendents/spec.md
const ELEVATION_TOLERANCE_M = 30
// The planet's finest zoom, as SC-002 was first run (T010). T018 re-runs it on the z13 readout.
const MAP_ZOOM = 12

const label = (degrees: number) => {
  const cls = slopeClass(degrees)
  return cls === null ? '<30' : cls === 45 ? '>=45' : `${cls}-${cls + 5}`
}

test('slope against ICGC at the control points', async () => {
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
  })
  try {
    const page = await browser.newPage()
    // Same decode as packages/map-engine/src/slope/browser-image.ts, run in a real browser.
    const decodeImage = async (bytes: ArrayBuffer) => {
      const base64 = Buffer.from(bytes).toString('base64')
      const out = await page.evaluate(async (b64) => {
        const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([raw]), {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        })
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('2D canvas is not available')
        ctx.drawImage(bitmap, 0, 0)
        const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
        let binary = ''
        for (let i = 0; i < data.length; i += 8192) {
          binary += String.fromCharCode(...data.subarray(i, i + 8192))
        }
        return { data: btoa(binary), width, height }
      }, base64)
      return {
        data: new Uint8ClampedArray(Buffer.from(out.data, 'base64')),
        width: out.width,
        height: out.height,
      }
    }

    const head = await fetch(MAPTERHORN_PLANET, { method: 'HEAD' })
    // The app's own archive access (PMTiles over range requests); only the image decode differs.
    const readPoint = createPointReader(
      { dem: rawDem(archiveDeps(MAPTERHORN_PLANET).getTile), decodeImage },
      MAP_ZOOM,
    )
    const readIcgc = await openIcgc()

    const rows: string[] = []
    let worst = 0
    let classMisses = 0
    let signed = 0
    for (const p of POINTS) {
      const ubac: PointReading | undefined = await readPoint(p.lon, p.lat)
      if (!ubac) throw new Error(`Ubac has no DEM data at ${p.name}`)
      const icgc = await readIcgc(p.lat, p.lon)
      const diff = ubac.slope - icgc.slope5m
      const agree = label(ubac.slope) === label(icgc.slope5m)
      worst = Math.max(worst, Math.abs(diff))
      signed += diff
      if (!agree) classMisses++
      rows.push(
        `| ${p.name} | ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} | ${icgc.slope5m.toFixed(1)} | ` +
          `${icgc.slope15m.toFixed(1)} | ${ubac.slope.toFixed(1)} | ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} | ` +
          `${label(icgc.slope5m)} / ${label(ubac.slope)} | ${agree ? 'yes' : 'no'} | ` +
          `${icgc.elevation.toFixed(0)} / ${ubac.elevation.toFixed(0)} (${(ubac.elevation - icgc.elevation).toFixed(0)}) |`,
      )
    }

    const lines = [
      '',
      `Ubac: ${MAPTERHORN_PLANET} (last modified ${head.headers.get('last-modified')}, etag ${head.headers.get('etag')}), DEM zoom ${MAP_ZOOM}, readPoint from @ubac/map-engine`,
      `ICGC: ${ICGC_DTM_URL} (last modified ${await icgcFileVersion()}), Horn on 5 m cells`,
      '',
      '| Point | Lat, lon | ICGC 5 m (deg) | ICGC 15 m (deg) | Ubac (deg) | Ubac - ICGC 5 m | Class ICGC / Ubac | Same class | Elevation ICGC / Ubac (diff, m) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      ...rows,
      '',
      `Largest absolute difference: ${worst.toFixed(1)} deg (tolerance ${TOLERANCE_DEGREES}).`,
      `Mean signed difference: ${(signed / POINTS.length).toFixed(1)} deg.`,
      `Class mismatches: ${classMisses} of ${POINTS.length}.`,
      `Elevation tolerance: ${ELEVATION_TOLERANCE_M} m.`,
      worst < TOLERANCE_DEGREES ? 'SC-002: PASS' : 'SC-002: FAIL',
      '',
    ]
    // Supplementary points: direction of the difference by ICGC slope class.
    const bands = new Map<string, number[]>()
    for (const p of SUPPLEMENTARY) {
      const ubac = await readPoint(p.lon, p.lat)
      if (!ubac) continue
      const icgc = await readIcgc(p.lat, p.lon)
      const key = label(icgc.slope5m)
      lines.push(
        `  ${p.name} ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}: ICGC ${icgc.slope5m.toFixed(1)}, Ubac ${ubac.slope.toFixed(1)}`,
      )
      bands.set(key, [...(bands.get(key) ?? []), ubac.slope - icgc.slope5m])
    }
    lines.push('Supplementary points (not part of the verdict), Ubac minus ICGC 5 m by ICGC class:')
    for (const [key, diffs] of [...bands].sort()) {
      const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length
      const max = Math.max(...diffs.map(Math.abs))
      const beyond = diffs.filter((d) => Math.abs(d) >= TOLERANCE_DEGREES).length
      lines.push(
        `  ${key}: n=${diffs.length}, mean ${mean >= 0 ? '+' : ''}${mean.toFixed(1)}, largest ${max.toFixed(1)}, beyond ${TOLERANCE_DEGREES} deg: ${beyond}`,
      )
    }
    console.log(lines.join('\n'))
    expect(rows).toHaveLength(POINTS.length)
    // Fails while the slope layer is outside the spec tolerance. T010 stays open until it passes.
    expect(worst, 'largest difference in degrees').toBeLessThan(TOLERANCE_DEGREES)
  } finally {
    await browser.close()
  }
})
