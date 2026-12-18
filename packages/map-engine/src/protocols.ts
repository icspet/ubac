import { addProtocol } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import { type ClassSource, createClassSource } from './slope/class-source'

let registered = false
let classSource: ClassSource | undefined

export interface ProtocolOptions {
  /** Folder URL of the slope archives. Unset or empty: `/slope-data/`. */
  slopeBaseUrl?: string | undefined
}

/** Registers the `pmtiles://` and `ubac-slope://` protocols once per page. */
export function registerProtocols(options: ProtocolOptions = {}): void {
  if (registered) return
  const protocol = new Protocol({ metadata: true })
  addProtocol('pmtiles', protocol.tile)
  // Precomputed class tiles. The client compute path (slope/protocol.ts) is no longer wired;
  // T033 deletes it.
  const source = createClassSource({ baseUrl: options.slopeBaseUrl })
  addProtocol('ubac-slope', async (params, abort) => ({
    data: await source.load(params.url, abort.signal),
  }))
  classSource = source
  registered = true
}

/**
 * The class source behind `ubac-slope://`, for coverage: `onCoverage` reports `data` or `no-data`
 * for each tile the layer reads, and `getClassTile` checks any tile. Undefined before
 * `registerProtocols`.
 */
export function slopeClassSource(): ClassSource | undefined {
  return classSource
}
