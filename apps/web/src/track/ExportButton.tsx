import { GPX_TYPE } from '@ubac/map-engine/track'
import { Icon } from '../ui/Icon'
import type { ExportReply } from './useLineProfile'

/** Safari reads the file after the click has returned, so its address is kept for a while. */
const RELEASE_AFTER_MS = 60_000
const FAILED = 'The GPX could not be saved.'
const PARTIAL = 'Some terrain data could not be loaded: the GPX has no elevation there.'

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
  /** Undefined when one is already being made. */
  make: () => Promise<ExportReply> | undefined
  /** What has to be said about the export, or nothing. */
  onNote: (note: string) => void
}

export function ExportButton({ disabled, fileName, make, onNote }: Props) {
  const save = async () => {
    const making = make()
    if (!making) return
    onNote('')
    const { text, partial } = await making
    if (text === null) return onNote(FAILED)
    try {
      download(fileName, text)
    } catch {
      return onNote(FAILED)
    }
    if (partial) onNote(PARTIAL)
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
