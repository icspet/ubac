import { ViewNotes } from './ViewNotes'

const NOTES = [
  'Snow depth measured at each station. It says nothing of the slopes around it, nor of stability.',
  'No station does not mean no snow.',
]

/** Of the snow measured at the stations (spec 020, FR-002). */
export function StationNotes() {
  return <ViewNotes notes={NOTES} />
}
