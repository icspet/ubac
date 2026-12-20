import { grafit } from '@ubac/design-tokens'
import type { Map as MapLibreMap } from 'maplibre-gl'

/** The id the peak layer asks for in `icon-image`. */
export const PEAK_ICON = 'ubac-peak'

/** The SVG is drawn at twice its size on screen, so it stays sharp on dense displays. */
export const PEAK_ICON_PIXEL_RATIO = 2

/**
 * The triangle on a summit: the light text tone with the halo colour as its outline, so it reads
 * on snow and on dark rock like the label under it. 24 x 20 SVG pixels, 12 x 10 on screen.
 */
export function peakIconSvg(): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="20" viewBox="0 0 24 20">' +
    `<path d="M12 2.5 22 17.5H2Z" fill="${grafit[50]}" stroke="${grafit[950]}" ` +
    'stroke-width="2" stroke-linejoin="round" paint-order="stroke"/></svg>'
  )
}

/**
 * Adds the triangle to the map's images. Browser only: it decodes the SVG with an `Image`. Safe
 * to call again, it does nothing once the image is there. When `signal` aborts (the map was
 * removed) the image is not added.
 */
export async function addPeakIcon(map: MapLibreMap, signal?: AbortSignal): Promise<void> {
  if (map.hasImage(PEAK_ICON)) return
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(peakIconSvg())}`
  await image.decode()
  if (signal?.aborted || map.hasImage(PEAK_ICON)) return
  map.addImage(PEAK_ICON, image, { pixelRatio: PEAK_ICON_PIXEL_RATIO })
}
