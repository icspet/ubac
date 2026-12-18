/** Whether a PMTiles fetch failed with HTTP 404: its fetch source throws this exact message. */
export const isNotFound = (error: unknown): boolean =>
  error instanceof Error && /^Bad response code: 404$/.test(error.message)
