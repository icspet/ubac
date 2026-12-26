/** Safari reads the file after the click has returned, so its address is kept for a while. */
const RELEASE_AFTER_MS = 60_000

/** Hands a file to the browser to save. Nothing is sent anywhere. */
export function download(name: string, file: Blob) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS)
}
