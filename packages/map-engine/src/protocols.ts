import { addProtocol } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import { registerSlopeProtocol } from './slope/protocol'

let registered = false

/** Registers the `pmtiles://` and `ubac-slope://` protocols once per page. */
export function registerProtocols(): void {
  if (registered) return
  const protocol = new Protocol({ metadata: true })
  addProtocol('pmtiles', protocol.tile)
  registerSlopeProtocol()
  registered = true
}
