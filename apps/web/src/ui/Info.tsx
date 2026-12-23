import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

/**
 * An "i" that shows the details of a panel. The text opens over the map or the panel, so no
 * button moves. It looks like the "i" of the map credit.
 */
export function Info({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    // On the document, so that this Escape is not also the point readout's, on the window.
    const onKey = (event: KeyboardEvent) => {
      // Already taken: the search list closes with it, or another "i".
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <button
        type="button"
        ref={button}
        className="info__button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0m5-3a1 1 0 1 0 2 0 1 1 0 1 0-2 0m0 3a1 1 0 1 1 2 0v3a1 1 0 1 1-2 0"
          />
        </svg>
      </button>
      <div id={id} className="info__panel" hidden={!open}>
        {children}
      </div>
    </>
  )
}
