import { expect, it } from 'vitest'
import { watchWorkers } from './workers'

class FakeWorker {
  terminated = 0
  terminate() {
    this.terminated++
  }
}

it('counts the workers by name, and takes out the ones that stop', () => {
  const scope = { Worker: FakeWorker as unknown as typeof Worker }
  const counts = watchWorkers(scope)
  const slope = new scope.Worker('w.js', { name: 'slope' })
  new scope.Worker('w.js', { name: 'slope' })
  new scope.Worker('map.js')
  slope.terminate()
  slope.terminate()
  expect((slope as unknown as FakeWorker).terminated).toBe(2)
  expect(counts()).toEqual([
    { name: 'maplibre', alive: 1, started: 1 },
    { name: 'slope', alive: 1, started: 2 },
  ])
})
