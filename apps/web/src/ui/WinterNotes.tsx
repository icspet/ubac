import { ViewNotes } from './ViewNotes'

const NOTES = [
  "Simulated snow, not today's. It says nothing of depth or stability.",
  'White does not mean skiable. Rock is an estimate from steepness, not a danger limit.',
]

/** Of the drawn winter map (spec 019, FR-002). */
export function WinterNotes() {
  return <ViewNotes notes={NOTES} />
}
