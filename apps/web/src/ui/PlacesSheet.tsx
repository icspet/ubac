import { formatCoordinates } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type FormEvent, useRef, useState } from 'react'
import { goToPlace } from '../map/searchTarget'
import { Icon } from './Icon'
import { NOT_KEPT, PLACE_MAX_NAME, type Place } from './places'
import type { Places } from './usePlaces'
import { ViewSheet } from './ViewSheet'

interface Props {
  map: MapLibreMap | null
  places: Places
  onGo: () => void
}

/** The third tab of a phone: the places the user keeps (spec 022). */
export function PlacesSheet({ map, places, onGo }: Props) {
  /** The place whose name is being written: `new` for the one on the screen. */
  const [naming, setNaming] = useState<string | null>(null)
  const [removed, setRemoved] = useState<{ place: Place; index: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const save = useRef<HTMLButtonElement>(null)

  /** What was said of the last change goes with the next one. */
  const change = (kept: boolean) => {
    setFailed(!kept)
    setRemoved(null)
    return kept
  }
  const saveView = (name: string) => {
    if (!map) return
    const { lng, lat } = map.getCenter()
    const camera = { lng, lat, zoom: map.getZoom(), pitch: map.getPitch() }
    if (change(places.save({ name, about: formatCoordinates({ lng, lat }), camera }))) close()
  }
  const close = () => {
    setNaming(null)
    save.current?.focus()
  }

  return (
    <ViewSheet
      map={map}
      tab="places"
      view="places"
      label="Places"
      title="Places"
      raised
      peek={null}
      aside={
        <button
          ref={save}
          type="button"
          className="text-button"
          aria-expanded={naming === 'new'}
          onClick={() => setNaming(naming === 'new' ? null : 'new')}
        >
          Save this place
        </button>
      }
    >
      {naming === 'new' && (
        <NameForm label="Name of this place" onName={saveView} onClose={close} />
      )}
      <div role="status">
        {failed && <p className="places__said">{NOT_KEPT}</p>}
        {removed && (
          <p className="places__said">
            {removed.place.name} removed.{' '}
            <button
              type="button"
              className="text-button"
              onClick={() => change(places.restore(removed.place, removed.index))}
            >
              Undo
            </button>
          </p>
        )}
      </div>
      {places.list.length === 0 ? (
        <p className="places__none">
          Nothing saved yet. Save the place on the screen, or press the star of one you search for.
          Places stay on this device.
        </p>
      ) : (
        <ul className="places">
          {places.list.map((place, index) => (
            <li key={place.id}>
              {naming === place.id ? (
                <NameForm
                  label={`New name of ${place.name}`}
                  name={place.name}
                  onName={(name) => {
                    if (change(places.rename(place.id, name))) setNaming(null)
                  }}
                  onClose={() => setNaming(null)}
                />
              ) : (
                <>
                  <button
                    type="button"
                    className="places__go"
                    onClick={() => {
                      if (map) goToPlace(map, place.camera)
                      onGo()
                    }}
                  >
                    <bdi>{place.name}</bdi>
                    {place.about && <small>{place.about}</small>}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Rename ${place.name}`}
                    onClick={() => setNaming(place.id)}
                  >
                    <Icon name="draw" />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove ${place.name}`}
                    onClick={() => {
                      if (change(places.remove(place.id))) setRemoved({ place, index })
                    }}
                  >
                    <Icon name="clear" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </ViewSheet>
  )
}

interface NameProps {
  label: string
  name?: string
  onName: (name: string) => void
  onClose: () => void
}

function NameForm({ label, name = '', onName, onClose }: NameProps) {
  const [words, setWords] = useState(name)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (words.trim()) onName(words)
  }
  return (
    <form
      className="places__name"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onClose()
      }}
    >
      <input
        className="text-field"
        type="text"
        aria-label={label}
        placeholder="Name"
        // Asked for by the press that opened it.
        // biome-ignore lint/a11y/noAutofocus: the field is what the button opens
        autoFocus
        value={words}
        maxLength={PLACE_MAX_NAME}
        autoComplete="off"
        enterKeyHint="done"
        dir="auto"
        onChange={(event) => setWords(event.target.value)}
      />
      <button type="submit" className="text-button" disabled={!words.trim()}>
        Save
      </button>
      <button type="button" className="text-button" onClick={onClose}>
        Cancel
      </button>
    </form>
  )
}
