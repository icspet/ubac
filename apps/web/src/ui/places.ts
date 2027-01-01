import type { CameraState } from '@ubac/map-engine'

/** Where the camera was: the view and the heading are not kept, they stay as they are. */
export type PlaceCamera = Pick<CameraState, 'lng' | 'lat' | 'zoom' | 'pitch'>

export interface Place {
  id: string
  name: string
  /** What it is, for a result of the search: "Peak, Andorra". */
  about?: string
  camera: PlaceCamera
}

const PLACES_KEY = 'ubac:places'
export const PLACE_MAX_NAME = 80

/** Said where a place was to be saved: the store is full or blocked. */
export const NOT_KEPT = 'This browser does not let Ubac save places.'

const clean = (name: unknown) =>
  typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, PLACE_MAX_NAME) : ''

const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max

/** What was written by hand, or cut short, is left out: a bad place would stop the map. */
function readPlace(value: unknown): Place | null {
  const { id, name, about, camera } = (value ?? {}) as Partial<Place>
  const { lng, lat, zoom, pitch } = (camera ?? {}) as Partial<PlaceCamera>
  if (typeof id !== 'string' || !id || !clean(name)) return null
  if (!within(lng, -180, 180) || !within(lat, -85, 85)) return null
  if (!within(zoom, 0, 24) || !within(pitch, 0, 85)) return null
  return {
    id,
    name: clean(name),
    ...(typeof about === 'string' && about && { about }),
    camera: { lng, lat, zoom, pitch },
  }
}

/** The saved places, the last one first. None from a blocked or damaged store, never a crash. */
export function loadPlaces(storage?: Pick<Storage, 'getItem'>): Place[] {
  try {
    const saved: unknown = JSON.parse((storage ?? window.localStorage).getItem(PLACES_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.map(readPlace).filter((place) => place !== null) : []
  } catch {
    return []
  }
}

/** Whether they were kept: a store can be full or blocked. */
export function savePlaces(places: Place[], storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    ;(storage ?? window.localStorage).setItem(PLACES_KEY, JSON.stringify(places))
    return true
  } catch {
    return false
  }
}

/** Not `randomUUID`, which a page served without https does not have. */
const newId = () => crypto.getRandomValues(new Uint32Array(4)).join('-')

export const withPlace = (places: Place[], place: Omit<Place, 'id'>): Place[] => [
  { ...place, name: clean(place.name), id: newId() },
  ...places,
]

export const renamed = (places: Place[], id: string, name: string): Place[] =>
  places.map((place) => (place.id === id && clean(name) ? { ...place, name: clean(name) } : place))

/** The one saved from the same result: its name can have been changed since. */
export const savedAt = (places: Place[], { lng, lat }: PlaceCamera): Place | undefined =>
  places.find(({ camera }) => camera.lng === lng && camera.lat === lat)
