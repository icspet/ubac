/**
 * A soft change of what the map draws. A paint transition cannot do it: over 3D terrain MapLibre
 * draws the layers into textures once and does not redraw them while a transition runs. So the
 * map as it is gets copied over itself, the change is made under the copy, and the copy fades out,
 * which costs the GPU one composited layer and no redraw of the terrain.
 */
import { motion } from '@ubac/design-tokens'

export interface FadeMap {
  getCanvas: () => HTMLCanvasElement
  once: (type: 'render', listener: () => void) => unknown
  off: (type: 'render', listener: () => void) => unknown
  triggerRepaint: () => void
}

/**
 * Calls `change` with a picture of the map over it, and fades the picture out. The returned stop
 * takes the picture away at once; `change` is then not called if it has not been yet.
 */
export function crossfade(map: FadeMap, change: () => void, ms: number): () => void {
  let picture: HTMLCanvasElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const fadeOut = () => {
    if (!picture) return
    picture.style.opacity = '0'
    timer = setTimeout(stop, ms)
  }
  // The canvas keeps its picture only while the frame that drew it is running.
  const copy = () => {
    const drawn = map.getCanvas()
    picture = drawn.ownerDocument.createElement('canvas')
    picture.className = 'reveal-fade'
    picture.width = drawn.width
    picture.height = drawn.height
    Object.assign(picture.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: drawn.style.width,
      height: drawn.style.height,
      pointerEvents: 'none',
      transition: `opacity ${ms}ms ${motion.ease}`,
    })
    picture.getContext('2d')?.drawImage(drawn, 0, 0)
    drawn.after(picture)
    change()
    // The next frame has the change.
    map.once('render', fadeOut)
    map.triggerRepaint()
  }
  function stop() {
    clearTimeout(timer)
    map.off('render', copy)
    map.off('render', fadeOut)
    picture?.remove()
    picture = undefined
  }

  map.once('render', copy)
  map.triggerRepaint()
  return stop
}
