import { describe, expect, it, vi } from 'vitest'
import { reliefLoader } from './relief-loader'

const bytes = (n: number) => new Uint8Array([n]).buffer
const url = 'ubac-relief://15/16443/12085'
const signal = new AbortController().signal
const window = { parent: { z: 13, x: 4110, y: 3021 }, scale: 4, x0: 384, y0: 128, size: 128 }

function setup(relief: unknown) {
  const resample = vi.fn(async () => bytes(99))
  const log = vi.fn()
  const getReliefData = vi.fn(async () => relief as never)
  return {
    load: reliefLoader({ dem: { getReliefData }, resample, log }),
    resample,
    log,
    getReliefData,
  }
}

describe('relief tiles', () => {
  it('passes a tile that exists through untouched, without the worker', async () => {
    const data = bytes(15)
    const { load, resample, getReliefData } = setup({ data, dataZoom: 15 })
    const tile = await load(url, signal)
    expect(tile.data?.buffer).toBe(data)
    expect(resample).not.toHaveBeenCalled()
    expect(getReliefData).toHaveBeenCalledWith({ z: 15, x: 16443, y: 12085 }, signal)
  })

  it('resamples a parent in the worker', async () => {
    const { load, resample, log } = setup({ data: bytes(13), dataZoom: 13, window })
    expect(await load(url, signal)).toMatchObject({
      data: new Uint8Array([99]),
      keep: true,
      coarse: true,
    })
    expect(resample).toHaveBeenCalledWith(bytes(13), window, signal)
    expect(log).not.toHaveBeenCalled()
  })

  it('logs a failed finer read with its cause and does not keep the tile', async () => {
    const failure = new Error('Bad response code: 503')
    const { load, log } = setup({ data: bytes(12), dataZoom: 12, window, failure })
    expect((await load(url, signal)).keep).toBe(false)
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/15\/16443\/12085.*z12.*503/))
  })

  it('answers no data only when there is none', async () => {
    expect((await setup(undefined).load(url, signal)).data).toBeNull()
  })
})
