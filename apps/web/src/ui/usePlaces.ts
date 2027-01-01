import { useCallback, useEffect, useMemo, useState } from 'react'
import { loadPlaces, type Place, renamed, savePlaces, withPlace } from './places'

export interface Places {
  list: Place[]
  /** Each says whether it was kept on the device. */
  save: (place: Omit<Place, 'id'>) => boolean
  rename: (id: string, name: string) => boolean
  remove: (id: string) => boolean
  /** Back where it was, as the list was before it was removed. */
  restore: (place: Place, index: number) => boolean
}

/** The places the user keeps, on this device and nowhere else (constitution VI). */
export function usePlaces(): Places {
  const [list, setList] = useState(() => loadPlaces())

  // Another tab of the map writes the same list.
  useEffect(() => {
    const changed = () => setList(loadPlaces())
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])

  const change = useCallback((next: (places: Place[]) => Place[]) => {
    const places = next(loadPlaces())
    const kept = savePlaces(places)
    if (kept) setList(places)
    return kept
  }, [])

  return useMemo(
    () => ({
      list,
      save: (place) => change((places) => withPlace(places, place)),
      rename: (id, name) => change((places) => renamed(places, id, name)),
      remove: (id) => change((places) => places.filter((place) => place.id !== id)),
      restore: (place, index) => change((places) => places.toSpliced(index, 0, place)),
    }),
    [list, change],
  )
}
