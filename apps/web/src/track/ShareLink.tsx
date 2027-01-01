import {
  LINK_MAX_METRES,
  LINK_MAX_NAME,
  type LineToLink,
  type LinkResult,
} from '@ubac/map-engine/track'
import { useEffect, useRef, useState } from 'react'
import { LinkCopyButton } from '../ui/CopyLink'
import { SIMPLIFIED_NOTE } from '../ui/filterNote'
import { Icon } from '../ui/Icon'
import { REST_MS } from './rest'
import { linkInWorker } from './writeInWorker'

const INSTEAD = 'You can send the exported GPX file instead.'

/** Why there is no link. Null is one that could not be worked out. */
const without = (result: LinkResult | null) =>
  result === null
    ? `The link could not be made. ${INSTEAD}`
    : result.url === null && result.tooLong
      ? `This line is longer than ${LINK_MAX_METRES / 1000} km, too long to share in a link. ${INSTEAD}`
      : `This line is too long for a link. ${INSTEAD}`

interface Made {
  line: LineToLink
  name: string
  result: LinkResult | null
}

interface Props {
  line: LineToLink
  name: string
  onName: (name: string) => void
  onClose: () => void
}

/** What is asked before a line leaves in a link: it goes to whoever has it (constitution VI). */
export function ShareLink({ line, name, onName, onClose }: Props) {
  // The line once it has rested: not one for each step of a trim being dragged.
  const [rested, setRested] = useState(line)
  useEffect(() => {
    const timer = window.setTimeout(() => setRested(line), REST_MS)
    return () => window.clearTimeout(timer)
  }, [line])
  const [made, setMade] = useState<Made>()
  const maker = useRef<ReturnType<typeof linkInWorker>>(null)
  useEffect(() => {
    const worker = linkInWorker(
      rested,
      `${window.location.origin}${window.location.pathname}`,
      (name, result) => setMade({ line: rested, name, result }),
    )
    maker.current = worker
    return () => worker.stop()
  }, [rested])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new worker is asked again
  useEffect(() => maker.current?.ask(name), [rested, name])
  // Never the link of the line or the name before.
  const ready = made?.line === line && (made.result === null || made.name === name)
  const url = ready ? (made.result?.url ?? null) : null
  const box = useRef<HTMLDivElement>(null)
  // Not the name: that would bring the keyboard up over the warning.
  useEffect(() => box.current?.focus(), [])
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would take the warning as its legend
    <div
      ref={box}
      className="share"
      role="group"
      aria-label="Copy link"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onClose()
      }}
    >
      <p className="share__warning">Anyone with the link can see this line.</p>
      <button
        type="button"
        className="share__close icon-button"
        aria-label="Close"
        onClick={onClose}
      >
        <Icon name="close" />
      </button>
      {/* With the warning, in sight as the box opens: it is read before the link leaves
          (constitution I). */}
      {made?.result?.url != null && made.result.simplified && (
        <p className="share__simplified">{SIMPLIFIED_NOTE}</p>
      )}
      <label className="share__name">
        Name
        <input
          className="text-field"
          type="text"
          value={name}
          maxLength={LINK_MAX_NAME}
          autoComplete="off"
          dir="auto"
          onChange={(event) => onName(event.target.value)}
        />
      </label>
      {ready && url === null ? (
        <p className="share__long" role="status">
          {without(made.result)}
        </p>
      ) : (
        <LinkCopyButton
          className="profile__button"
          disabled={url === null}
          about={url}
          text={() => url ?? ''}
        />
      )}
    </div>
  )
}
