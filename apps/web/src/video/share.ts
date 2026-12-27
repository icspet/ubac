/** Whether the system can hand the file to another app. Nothing is sent before the user picks one. */
export const canShare = (file: File) => navigator.canShare?.({ files: [file] }) === true

export function shareFile(file: File) {
  // Closing the system's sheet rejects: there is nothing to say of it.
  navigator.share({ files: [file] }).catch(() => {})
}
