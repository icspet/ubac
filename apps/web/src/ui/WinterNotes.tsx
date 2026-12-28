const WINTER_NOTE = "Simulated snow, not today's. It says nothing of depth or stability."
const WINTER_ROCK_NOTE =
  'White does not mean skiable. Rock is an estimate from steepness, not a danger limit.'

/**
 * What must be read wherever the drawn winter map is seen (spec 019, FR-002): in its legend, on a
 * docked point card, which puts the legend away, and in the panel of a line where that covers it.
 */
export function WinterNotes() {
  return (
    <div className="winter-notes">
      <p className="legend__note">{WINTER_NOTE}</p>
      <p className="legend__note">{WINTER_ROCK_NOTE}</p>
    </div>
  )
}
