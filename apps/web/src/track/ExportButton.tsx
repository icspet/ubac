import { GPX_TYPE } from '@ubac/map-engine/track'
import { useRef } from 'react'
import { Icon } from '../ui/Icon'
import type { ExportReply } from './useLineProfile'

/** Safari reads the file after the click has returned, so its address is kept for a while. */
const RELEASE_AFTER_MS = 60_000
const FAILED = 'The GPX could not be saved.'

/** Hands the text to the browser to save. Nothing is sent anywhere. */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: GPX_TYPE }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS)
}

interface Props {
  disabled: boolean
  fileName: string
  make: () => Promise<ExportReply>
  /** What is said when the reply is partial. */
  partialNote: string
  /** What has to be said about the export, or nothing. */
  onNote: (note: string) => void
}

export function ExportButton({ disabled, fileName, make, partialNote, onNote }: Props) {
  // A second click while one is being made would save it twice.
  const busy = useRef(false)
  const save = async () => {
    if (busy.current) return
    busy.current = true
    onNote('')
    const { text, partial } = await make().catch(() => ({ text: null, partial: false }))
    busy.current = false
    if (text === null) return onNote(FAILED)
    try {
      download(fileName, text)
    } catch {
      return onNote(FAILED)
    }
    if (partial) onNote(partialNote)
  }
  return (
    <button
      type="button"
      className="track-panel__export icon-button"
      aria-label="Export GPX"
      title="Export GPX"
      disabled={disabled}
      onClick={() => void save()}
    >
      <Icon name="export" />
    </button>
  )
}
