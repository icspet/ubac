import { describe, expect, it } from 'vitest'
import { views } from '../camera'
import { prefetchUrls, READ_AHEAD } from './destination'

const size = { width: 1280, height: 750 }

describe('prefetchUrls', () => {
  it('asks for the slope classes of the destination at the zoom the layer reads them', () => {
    const urls = prefetchUrls('slope', views.pirineus, size)
    expect(urls).toHaveLength(READ_AHEAD)
    for (const url of urls) expect(url).toMatch(/^ubac-slope:\/\/12\/\d+\/\d+$/)
    const close = prefetchUrls('slope', { ...views.pirineus, zoom: 15 }, size)
    for (const url of close) expect(url).toMatch(/^ubac-slope:\/\/15\//)
  })

  it('starts with the tile under the centre', () => {
    const [first] = prefetchUrls('slope', views.pirineus, size)
    // 1.55 E, 42.62 N is at 2065.6, 1510.97 in zoom 12 tiles.
    expect(first).toBe('ubac-slope://12/2065/1510')
  })

  it('asks for no slope where the layer is hidden', () => {
    expect(prefetchUrls('slope', views.europe, size)).toEqual([])
  })

  it('asks for the elevation the colours are painted from', () => {
    const urls = prefetchUrls('elevation', views.pirineus, size)
    for (const url of urls) expect(url).toMatch(/^ubac-relief:\/\/11\//)
    const sharp = prefetchUrls('elevation', views.pirineus, size, 256)
    for (const url of sharp) expect(url).toMatch(/^ubac-relief:\/\/12\//)
  })
})
