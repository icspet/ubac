import { Fragment } from 'react'

/**
 * What must be read wherever a view's data is seen: in its legend, on a card that puts the legend
 * away, and in the panel of a line where that covers it.
 */
export function ViewNotes({ notes }: { notes: readonly string[] }) {
  return (
    <div className="view-notes">
      {notes.map((note) => (
        // The space keeps them apart where they run as one paragraph.
        <Fragment key={note}>
          <p className="legend__note">{note}</p>{' '}
        </Fragment>
      ))}
    </div>
  )
}
