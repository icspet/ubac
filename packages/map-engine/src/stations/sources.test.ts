import { describe, expect, it, vi } from 'vitest'
import { STATION_SOURCES, type StationDeps } from './sources'

const source = (id: string) => {
  const found = STATION_SOURCES.find((s) => s.id === id)
  if (!found) throw new Error(`No source ${id}`)
  return found
}

function deps(status: (url: string) => number) {
  const readNivo = vi.fn<StationDeps['readNivo']>(async () => [])
  const get: StationDeps['get'] = async (url) =>
    new Response(url.includes('nivo_') ? 'gz' : '[]', { status: status(url) })
  return { get, readNivo }
}

describe('loading a source', () => {
  it('reads Météo-France without the new year file while it does not exist', async () => {
    const d = deps((url) => (url.includes('nivo_2027') ? 404 : 200))
    await source('meteofrance').load(d, Date.parse('2027-01-02T12:00:00Z'))
    expect(d.readNivo.mock.calls[0]?.[0]).toHaveLength(1)
  })

  it.each([
    [
      'the file of the year before is missing on 1 January',
      '2027-01-01T12:00:00Z',
      'nivo_2026',
      404,
    ],
    ['the year file is missing on 3 January', '2027-01-03T12:00:00Z', 'nivo_2027', 404],
    ['the new year file fails otherwise', '2027-01-01T12:00:00Z', 'nivo_2027', 503],
  ])('fails when %s', async (_, now, file, code) => {
    const d = deps((url) => (url.includes(file) ? code : 200))
    await expect(source('meteofrance').load(d, Date.parse(now))).rejects.toThrow(`HTTP ${code}`)
  })

  it('fails Meteocat when either of its answers does', async () => {
    const d = deps((url) => (url.includes('yqwd-vj5e') ? 500 : 200))
    await expect(source('meteocat').load(d, Date.now())).rejects.toThrow('HTTP 500')
  })
})
