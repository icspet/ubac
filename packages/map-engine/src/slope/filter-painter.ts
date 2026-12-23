/**
 * Paints the terrain filter of one tile with WebGL2, from Terrarium elevation textures. It runs in
 * the filter worker; tests run it on the page.
 */
import { type FilterUniforms, FRAGMENT_SHADER, VERTEX_SHADER } from './filter-shader'

const SIDES = ['north', 'south', 'west', 'east'] as const
/** Elevation textures kept, about 1 MB each. A view uses a handful and their neighbours. */
const TEXTURES_KEPT = 48

export interface PaintJob {
  /** Texture keys, given to `upload` before. A missing side repeats the edge pixel. */
  centre: string
  sides: readonly (string | undefined)[]
  uniforms: FilterUniforms
  /** The window of the elevation tile to paint. */
  corner: readonly [number, number]
  scale: number
  solid?: boolean
}

export function createFilterPainter(canvas: OffscreenCanvas) {
  const context = canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!context) throw new Error('WebGL2 is not available')
  const gl = context
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('Cannot create the filter shader')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Cannot compile the filter shader: ${gl.getShaderInfoLog(shader)}`)
    }
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Cannot link the filter shader: ${gl.getProgramInfoLog(program)}`)
  }
  gl.useProgram(program)
  const at = (name: string) => gl.getUniformLocation(program, name)
  for (const [i, name] of ['centre', ...SIDES].entries()) gl.uniform1i(at(name), i)

  // Oldest first, as a Map keeps the order of insertion.
  const textures = new Map<string, WebGLTexture>()
  const touch = (key: string) => {
    const texture = textures.get(key)
    if (!texture) return undefined
    textures.delete(key)
    textures.set(key, texture)
    return texture
  }

  return {
    has: (key: string) => touch(key) !== undefined,

    /** An image decoded with no colour conversion and no premultiplied alpha, or raw RGBA. */
    upload(key: string, image: ImageBitmap | { data: Uint8ClampedArray; size: number }) {
      const before = textures.get(key)
      if (before) {
        gl.deleteTexture(before)
        textures.delete(key)
      }
      const texture = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      if ('size' in image) {
        const bytes = new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.length)
        const { size } = image
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      textures.set(key, texture)
      for (const [oldest, old] of textures) {
        if (textures.size <= TEXTURES_KEPT) break
        gl.deleteTexture(old)
        textures.delete(oldest)
      }
    },

    /** The tile, and whether any of its pixels matches. */
    async paint(job: PaintJob): Promise<{ bitmap: ImageBitmap; matched: boolean }> {
      const centre = touch(job.centre)
      if (!centre) throw new Error(`No elevation texture for ${job.centre}`)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, centre)
      for (const [i, name] of SIDES.entries()) {
        const key = job.sides[i]
        const side = key === undefined ? undefined : touch(key)
        gl.activeTexture(gl.TEXTURE1 + i)
        gl.bindTexture(gl.TEXTURE_2D, side ?? centre)
        gl.uniform1i(at(`has${name[0]?.toUpperCase()}${name.slice(1)}`), side ? 1 : 0)
      }
      for (const [name, value] of Object.entries(job.uniforms)) {
        if (name === 'sectors') gl.uniform1i(at(name), value)
        else gl.uniform1f(at(name), value)
      }
      gl.uniform2i(at('corner'), job.corner[0], job.corner[1])
      gl.uniform1i(at('scale'), job.scale)
      gl.uniform1i(at('solid'), job.solid ? 1 : 0)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      const query = gl.createQuery()
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, query)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.endQuery(gl.ANY_SAMPLES_PASSED)
      // Taken before yielding: another paint would draw over the canvas.
      const bitmap = canvas.transferToImageBitmap()
      gl.flush()
      // The answer of a query arrives in a later task.
      while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        if (gl.isContextLost()) throw new Error('The WebGL context was lost')
        await new Promise((resolve) => setTimeout(resolve, 1))
      }
      const matched = Boolean(gl.getQueryParameter(query, gl.QUERY_RESULT))
      gl.deleteQuery(query)
      return { bitmap, matched }
    },
  }
}
