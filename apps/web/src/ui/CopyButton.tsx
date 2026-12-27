import { type ReactNode, useEffect, useState } from 'react'
import { Icon } from './Icon'
import type { IconName } from './icons'

/** How long the button says it has copied. */
const SAID_MS = 2500

interface Props {
  className: string
  icon: IconName
  /** The words on the button, before and after. */
  label: ReactNode
  done: ReactNode
  /** What a screen reader hears once it has copied. */
  said: string
  /** Over the box that shows the text to copy by hand. */
  ask: string
  /** What the text is about: once that changes, the button no longer says it has copied. */
  about: unknown
  text: () => string
  disabled?: boolean | undefined
}

/**
 * Copies a text and says so without moving anything. A refused clipboard shows the text to copy by
 * hand.
 */
export function CopyButton(props: Props) {
  const { className, icon, label, done, said, ask, about, text, disabled } = props
  const [sent, setSent] = useState<{ about: unknown } | null>(null)
  const copied = sent !== null && Object.is(sent.about, about)
  useEffect(() => {
    if (!sent) return
    const timer = setTimeout(() => setSent(null), SAID_MS)
    return () => clearTimeout(timer)
  }, [sent])

  const copy = async () => {
    const value = text()
    try {
      // `clipboard` is missing on a page served without HTTPS, which throws here too.
      await navigator.clipboard.writeText(value)
      setSent({ about })
    } catch {
      window.prompt(ask, value)
    }
  }

  return (
    <>
      <button
        type="button"
        className={`${className} copy-button`}
        disabled={disabled}
        onClick={copy}
      >
        <Icon name={icon} />
        <span className="copy-button__words">
          <span style={{ visibility: copied ? 'hidden' : 'visible' }}>{label}</span>
          <span style={{ visibility: copied ? 'visible' : 'hidden' }}>{done}</span>
        </span>
      </button>
      <span className="visually-hidden" role="status">
        {copied ? said : ''}
      </span>
    </>
  )
}
