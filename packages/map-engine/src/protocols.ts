import { addProtocol } from 'maplibre-gl'
import { Protocol } from 'pmtiles'

let registered = false

/** Registers the `pmtiles://` protocol once per page. */
export function registerProtocols(): void {
  if (registered) return
  const protocol = new Protocol({ metadata: true })
  addProtocol('pmtiles', protocol.tile)
  registered = true
}
