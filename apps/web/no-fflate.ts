/**
 * Stands in for `fflate`, which `pmtiles` keeps for browsers without `DecompressionStream` and which
 * weighed 6.5 KB over the page and its workers. Safari before 16.4 cannot read our code in any
 * case; what is lost is the map on Firefox 105 to 112.
 */
export function decompressSync(): never {
  throw new Error('This browser cannot decompress map data')
}
