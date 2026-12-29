/**
 * Paints the terrain filter of one tile with WebGL2, from Terrarium elevation textures. It runs in
 * the filter worker; tests run it on the page.
 */
import type { Hole } from '../unknown/ground'
import { FRAGMENT_SHADER, GROUND_SHADER, VERTEX_SHADER } from './filter-glsl'
import type { FilterUniforms } from './filter-shader'
import { type Neighbour, neighbourOffset } from './interpolate'

/** Elevation textures kept, about 1 MB each. A view uses a handful and their neighbours. */
const TEXTURES_KEPT = 48

export interface PaintJob {
  /** Texture keys, given to `upload` before. A missing neighbour repeats the edge pixel. */
  centre: string
  around: Partial<Record<Neighbour, string>>
  /** The class indices of a tile under z13, in the red, uploaded as the elevation is. */
  classes?: string | undefined
  uniforms: FilterUniforms
  /** The square of the centre tile that is painted: left, top and side, in its pixels. */
  window: readonly [number, number, number]
  /** Painted pixels per elevation pixel along a side; the canvas is that much larger. */
  scale: number
  solid?: boolean
}

export function createFilterPainter(canvas: OffscreenCanvas) {
  const context = canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!context) throw new Error('WebGL2 is not available')
  const gl = context
  const programOf = (fragment: string) => {
    const program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, fragment],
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
    return { program, at: (name: string) => gl.getUniformLocation(program, name) }
  }
  const finding = programOf(GROUND_SHADER)
  const marking = programOf(FRAGMENT_SHADER)
  /** The place of a tile in the 3 x 3 around the centre one, row by row. */
  const place = (name: Neighbour) => {
    const [dx, dy] = neighbourOffset(name)
    return (dy + 1) * 3 + dx + 1
  }
  const CENTRE = 4
  gl.useProgram(finding.program)
  for (let i = 0; i < 9; i++) gl.uniform1i(finding.at(`tile${i}`), i)
  // What the first pass finds, on a unit of its own.
  gl.useProgram(marking.program)
  gl.uniform1i(marking.at('grounds'), 9)
  gl.uniform1i(marking.at('classes'), 10)

  /**
   * A texture that could not be allocated reads as zeros with no exception, and zeros are flat
   * ground: what failed is thrown, so that the tile is said to have failed.
   */
  const check = (what: string, complete = true) => {
    const error = gl.getError()
    if (error !== gl.NO_ERROR || !complete) {
      throw new Error(`No room for ${what}: WebGL error ${error}`)
    }
  }

  const grounds = gl.createTexture()
  const found = gl.createFramebuffer()
  let foundSide = 0
  /** Room for a square of `side` elevation pixels and one past it on each side. */
  const room = (side: number) => {
    gl.activeTexture(gl.TEXTURE9)
    gl.bindTexture(gl.TEXTURE_2D, grounds)
    if (side === foundSide) return
    foundSide = 0
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32I, side, side, 0, gl.RGBA_INTEGER, gl.INT, null)
    // An integer texture cannot be filtered.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, found)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, grounds, 0)
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
    check('the ground of the filter', status === gl.FRAMEBUFFER_COMPLETE)
    foundSide = side
  }

  // Oldest first, as a Map keeps the order of insertion.
  const textures = new Map<string, { texture: WebGLTexture; size: number }>()
  const touch = (key: string) => {
    const held = textures.get(key)
    if (!held) return undefined
    textures.delete(key)
    textures.set(key, held)
    return held
  }

  return {
    has: (key: string) => touch(key) !== undefined,

    /**
     * An image decoded with no colour conversion and no premultiplied alpha, or raw RGBA.
     * `holes`: of a class tile, the parts with no data, written as a class past the last one, which
     * no filter lets through (`classMax`).
     */
    upload(
      key: string,
      image: ImageBitmap | { data: Uint8ClampedArray; size: number },
      holes: readonly Hole[] = [],
    ) {
      const before = textures.get(key)
      if (before) {
        gl.deleteTexture(before.texture)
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
      for (const { x, y, side } of holes) {
        const width = 'size' in image ? image.size : image.width
        const [left, top, size] = [x, y, side].map((part) => Math.round(part * width)) as number[]
        const past = new Uint8Array(4 * (size as number) ** 2).fill(255)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          left as number,
          top as number,
          size as number,
          size as number,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          past,
        )
      }
      try {
        check(`the elevation texture ${key}`)
      } catch (error) {
        gl.deleteTexture(texture)
        throw error
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      textures.set(key, { texture, size: 'size' in image ? image.size : image.width })
      for (const [oldest, old] of textures) {
        if (textures.size <= TEXTURES_KEPT) break
        gl.deleteTexture(old.texture)
        textures.delete(oldest)
      }
    },

    /** The tile, and whether any of its pixels matches. */
    async paint(job: PaintJob): Promise<{ bitmap: ImageBitmap; matched: boolean }> {
      const centre = touch(job.centre)
      if (!centre) throw new Error(`No elevation texture for ${job.centre}`)
      // A place with no tile is bound too, and never read.
      const tiles = Array.from({ length: 9 }, () => centre.texture)
      let present = 1 << CENTRE
      for (const [name, key] of Object.entries(job.around) as [Neighbour, string][]) {
        const held = touch(key)
        if (!held) continue
        tiles[place(name)] = held.texture
        present |= 1 << place(name)
      }
      for (const [i, texture] of tiles.entries()) {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, texture)
      }
      const classes = job.classes === undefined ? undefined : touch(job.classes)
      // Never painted from the coarse slope alone.
      if (job.classes !== undefined && classes?.size !== centre.size) {
        throw new Error(`No class texture for ${job.classes}`)
      }
      gl.activeTexture(gl.TEXTURE10)
      gl.bindTexture(gl.TEXTURE_2D, classes?.texture ?? null)
      const [x, y, side] = job.window
      /** Uses a program with what both passes are told. */
      const use = ({ program, at }: typeof finding) => {
        gl.useProgram(program)
        gl.uniform1i(at('present'), present)
        gl.uniform2i(at('origin'), x, y)
        gl.uniform1i(at('side'), side)
        gl.uniform1i(at('size'), centre.size)
      }
      room(side + 2)
      use(finding)
      gl.bindFramebuffer(gl.FRAMEBUFFER, found)
      gl.viewport(0, 0, side + 2, side + 2)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      use(marking)
      // Resizing clears the canvas and takes a new buffer: only when the size changes.
      if (canvas.width !== side * job.scale) canvas.width = canvas.height = side * job.scale
      for (const [name, value] of Object.entries(job.uniforms)) {
        if (name === 'sectors') gl.uniform1i(marking.at(name), value)
        else gl.uniform1f(marking.at(name), value)
      }
      gl.uniform1i(marking.at('classed'), classes ? 1 : 0)
      gl.uniform1i(marking.at('scale'), job.scale)
      gl.uniform1i(marking.at('solid'), job.solid ? 1 : 0)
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
