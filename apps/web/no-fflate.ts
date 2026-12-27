/**
 * Stands in for `fflate`, which `pmtiles` keeps for browsers without `DecompressionStream` and which
 * weighed 6.5 KB over the page and its workers. Those browsers cannot start the app in any case:
 * Safari before 16.4 has no `static {}` blocks and Firefox before 115 no `toReversed()`.
 */
export function decompressSync(): never {
  throw new Error('This browser cannot decompress map data')
}
