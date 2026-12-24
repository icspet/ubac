/**
 * A request to a third party that says nothing about the user: no cookies and no page address. It
 * gives up after `timeoutMs`.
 */
export function privateFetch(
  url: string,
  signal: AbortSignal,
  timeoutMs: number,
  init?: RequestInit,
): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
}
