/**
 * Stands in for the three photo services with tiles of one colour each, so that no test asks a live
 * service and a pixel says which service painted it.
 */
import { crc32, deflateSync } from 'node:zlib'
import type { Page } from '@playwright/test'

export type MockedService = 'pnoa' | 'ign' | 'icgc'

export type Rgb = [number, number, number]

export const COLOURS: Record<MockedService, Rgb> = {
  pnoa: [96, 128, 64],
  ign: [64, 96, 160],
  icgc: [160, 96, 64],
}

const HOSTS: Record<MockedService, string> = {
  pnoa: 'https://www.ign.es/wmts/pnoa-ma**',
  ign: 'https://data.geopf.fr/wmts**',
  icgc: 'https://geoserveis.icgc.cat/**',
}

export const PHOTO_URL = /www\.ign\.es|data\.geopf\.fr|geoserveis\.icgc\.cat/

/** The zoom level in the address of a tile, by name or in the path. */
const LEVEL = /tilematrix=(\d+)|\/(\d+)\/\d+\/\d+\.\w+$/i

/** A 256 px tile of one colour. */
function tile([r, g, b]: Rgb): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(256, 0)
  header.writeUInt32BE(256, 4)
  header.set([8, 2], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(256 * 3, Buffer.from([r, g, b]))])
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export interface AerialMock {
  /** Requests seen, with their zoom level and headers. */
  asked: { service: MockedService; level: number; headers: Record<string, string> }[]
  /** While a service is down it answers 503. */
  down: Set<MockedService>
  /** A tile it says yes to answers this status instead. */
  answer?: (service: MockedService, url: string) => number | undefined
  /** A colour of its own for a tile, in place of its service's. */
  paint?: (service: MockedService, url: string) => Rgb | undefined
  /** Holds every answer until called. */
  hold: () => () => void
}

export async function mockAerial(page: Page): Promise<AerialMock> {
  let gate = Promise.resolve()
  const mock: AerialMock = {
    asked: [],
    down: new Set(),
    hold: () => {
      let release = () => {}
      gate = new Promise((resolve) => {
        release = resolve
      })
      return release
    },
  }
  for (const service of Object.keys(HOSTS) as MockedService[]) {
    const body = tile(COLOURS[service])
    await page.route(HOSTS[service], async (route) => {
      const request = route.request()
      const level = Number(LEVEL.exec(request.url())?.slice(1).find(Boolean))
      mock.asked.push({ service, level, headers: await request.allHeaders() })
      await gate
      const headers = { 'access-control-allow-origin': '*' }
      const failed = mock.down.has(service) ? 503 : mock.answer?.(service, request.url())
      if (failed) return route.fulfill({ status: failed, headers, body: 'down' })
      const own = mock.paint?.(service, request.url())
      await route.fulfill({
        status: 200,
        headers,
        contentType: 'image/png',
        body: own ? tile(own) : body,
      })
    })
  }
  return mock
}
