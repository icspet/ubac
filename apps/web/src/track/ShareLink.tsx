import { LINK_MAX_NAME, type LineToLink, prepareLink } from '@ubac/map-engine/track'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LinkCopyButton } from '../ui/CopyLink'
import { Icon } from '../ui/Icon'

/** What is asked before a line leaves in a link: it goes to whoever has it (constitution VI). */
export function ShareLink({ line, onClose }: { line: LineToLink; onClose: () => void }) {
  const [name, setName] = useState('')
  const make = useMemo(
    () => prepareLink(line, `${window.location.origin}${window.location.pathname}`),
    [line],
  )
  const url = useMemo(() => make(name), [make, name])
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
      <label className="share__name">
        Name
        <input
          type="text"
          value={name}
          maxLength={LINK_MAX_NAME}
          autoComplete="off"
          dir="auto"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {url ? (
        <LinkCopyButton className="profile__button" about={url} text={() => url} />
      ) : (
        <p className="share__long" role="status">
          This line is too long for a link. You can send the exported GPX file instead.
        </p>
      )}
    </div>
  )
}
