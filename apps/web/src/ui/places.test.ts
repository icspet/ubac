import { describe, expect, it } from 'vitest'
import {
  loadPlaces,
  PLACE_MAX_NAME,
  type Place,
  renamed,
  savedAt,
  savePlaces,
  withPlace,
} from './places'

const camera = { lng: 0.6564, lat: 42.6314, zoom: 13, pitch: 60 }
const aneto: Place = { id: 'a', name: 'Aneto', about: 'Peak, Spain', camera }

const holding = (text: string | null) => ({ getItem: () => text })

describe('saved places', () => {
  it('reads back what was saved', () => {
    let kept = ''
    const setItem = (_: string, text: string) => {
      kept = text
    }
    expect(savePlaces([aneto], { setItem })).toBe(true)
    expect(loadPlaces(holding(kept))).toEqual([aneto])
  })

  it('puts the last one first, with an id and a clean name', () => {
    const [first, second] = withPlace([aneto], { name: '  Coll   de Besiberri ', camera })
    expect(first?.name).toBe('Coll de Besiberri')
    expect(first?.id).toBeTruthy()
    expect(second).toBe(aneto)
  })

  it('renames one, and keeps its name when the new one is empty', () => {
    expect(renamed([aneto], 'a', ' Tuca d’Aneto ')[0]?.name).toBe('Tuca d’Aneto')
    expect(renamed([aneto], 'a', '   ')).toEqual([aneto])
    expect(renamed([aneto], 'a', 'x'.repeat(200))[0]?.name).toHaveLength(PLACE_MAX_NAME)
  })

  it('finds the one saved from a result', () => {
    expect(savedAt([aneto], { ...camera, zoom: 9 })).toBe(aneto)
    expect(savedAt([aneto], { ...camera, lat: 42 })).toBeUndefined()
  })

  it.each([
    ['nothing', null],
    ['text that is no JSON', '[{'],
    ['another value', '{"id":"a"}'],
  ])('reads none from %s', (_, text) => {
    expect(loadPlaces(holding(text))).toEqual([])
  })

  it('leaves out a damaged place and keeps the others', () => {
    const bad = [
      null,
      { ...aneto, name: ' ' },
      { ...aneto, camera: { ...camera, lat: 'north' } },
      { ...aneto, camera: { ...camera, lat: 91 } },
      { ...aneto, camera: { ...camera, zoom: null } },
      { id: 'b', name: 'No camera' },
    ]
    expect(loadPlaces(holding(JSON.stringify([...bad, aneto])))).toEqual([aneto])
  })

  it('says when the store is blocked or full, and opens with none', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('full')
      },
    }
    expect(loadPlaces(blocked)).toEqual([])
    expect(savePlaces([aneto], blocked)).toBe(false)
  })
})
