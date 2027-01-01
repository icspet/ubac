import { unstopped } from './unstopped'

/** What a legend says of the state of its view, with a way to ask again for what did not load. */
export function LegendTrouble({ said, retry }: { said: string; retry: (() => void) | false }) {
  return (
    <div className="legend__trouble">
      <p className="legend__status" role="status" {...unstopped(said)}>
        {said}
      </p>
      {retry && (
        <button type="button" className="retry-button legend__retry" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}
