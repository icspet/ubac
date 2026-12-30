import { useEffect } from 'react'
import { download } from '../track/download'
import { canShare, shareFile } from './share'

/** Gives back the address of a finished file when it is replaced or put away. */
export function useFileUrl(url: string | null) {
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url)
  }, [url])
}

interface Props {
  noun: 'video' | 'poster' | 'card'
  step: 'checking' | 'cannot' | 'ready' | 'making' | 'failed' | 'done'
  /** The one made, once there is one. */
  file?: File | undefined
  onMake: () => void
  onCancel: () => void
}

/** The buttons of the dialog: make, cancel, and share or save what was made. */
export function MakerActions({ noun, step, file, onMake, onCancel }: Props) {
  return (
    <div className="video-dialog__actions">
      {(step === 'ready' || step === 'checking' || step === 'failed') && (
        <button
          type="button"
          className="video-dialog__main"
          disabled={step === 'checking'}
          onClick={onMake}
        >
          {step === 'failed' ? 'Try again' : `Make ${noun}`}
        </button>
      )}
      {step === 'making' && (
        <button type="button" className="retry-button" onClick={onCancel}>
          Cancel
        </button>
      )}
      {file && (
        <>
          {canShare(file) && (
            <button type="button" className="retry-button" onClick={() => shareFile(file)}>
              Share
            </button>
          )}
          <button
            type="button"
            className="video-dialog__main"
            onClick={() => download(file.name, file)}
          >
            Save {noun}
          </button>
        </>
      )}
    </div>
  )
}
