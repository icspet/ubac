/** SC-010 of spec 001: the most bytes one `slope-6-X-Y.pmtiles` archive may have. */
export const ARCHIVE_MAX_BYTES = 200_000_000

export interface ArchiveSize {
  file: string
  bytes: number
}

/** One line for each archive over `maxBytes`; none when all fit. A warning, not a build error. */
export function oversizeWarnings(
  archives: readonly ArchiveSize[],
  maxBytes: number = ARCHIVE_MAX_BYTES,
): string[] {
  return archives
    .filter(({ bytes }) => bytes > maxBytes)
    .map(
      ({ file, bytes }) =>
        `Warning: ${file} is ${(bytes / 1e6).toFixed(1)} MB (${bytes.toLocaleString('en-US')} bytes), ` +
        `over the limit of ${maxBytes / 1e6} MB per archive (SC-010).`,
    )
}
