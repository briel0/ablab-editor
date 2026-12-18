import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import type { BufferGeometry, Material } from 'three'
import type { SceneObject, Vec3 } from '../store'
import { SKIN_SIZE } from './size'
import type { Step } from './history'

// The paint of an object. The store keeps which object has which paint
// (`paints`, like the scripts); the pixels are mutable and are changed in
// place (performance rule 6). Copies share one Paint until one is painted.

export interface Paint {
  /** Shape it was painted on: another shape ignores it (undo brings it back). */
  signature: string
  /** Object size when the skin was laid out; resizing stretches the paint. */
  layoutScale: Vec3
  /** Of the object it was laid out on: a changed model ignores the paint. */
  triangles: number
  /** RGBA; alpha 0 = the object's own color. */
  pixels: Uint8Array
  texture: DataTexture
  /** Skin coordinates of each mesh. Null until laid out (after loading). */
  uvs: Float32Array[] | null
  past: Step[]
  future: Step[]
  geometries: (BufferGeometry | undefined)[]
  materials: Map<Material, Material>
  /** More than one object (or the clipboard) has it: clone before changing. */
  shared: boolean
  /** The pixels as saved (compressed). Null = nothing to save yet. */
  data: string | null
  /** Counts changes, so a slow compression never overwrites a newer one. */
  revision: number
  /** Resolves when the saved pixels are in `pixels`. */
  ready: Promise<void>
}

/** The open workshop, for the top bar's Desfazer / Refazer. */
export const workshopHistory = { current: null as { undo: () => void; redo: () => void } | null }

export const signatureOf = (o: SceneObject) =>
  o.kind === 'model' ? `m:${o.modelId}` : `p:${o.shape}:${o.round ?? 0}:${JSON.stringify(o.profile ?? o.points ?? '')}`

/** `paint` if it fits the object as it is now. */
export function paintOf(o: SceneObject | undefined, paint: Paint | undefined): Paint | null {
  return o && paint && paint.signature === signatureOf(o) ? paint : null
}

export function createPaint(signature: string, layoutScale: Vec3, triangles: number, data: string | null = null): Paint {
  const pixels = new Uint8Array(SKIN_SIZE * SKIN_SIZE * 4)
  const texture = new DataTexture(pixels, SKIN_SIZE, SKIN_SIZE)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  const paint: Paint = {
    signature, layoutScale, triangles, pixels, texture, uvs: null, past: [], future: [], geometries: [],
    materials: new Map(), shared: false, data, revision: 0, ready: Promise.resolve(),
  }
  if (data)
    paint.ready = decodePixels(data, pixels)
      .then(() => void (texture.needsUpdate = true))
      .catch((error) => console.error(error)) // `data` stays, so saving keeps it
  return paint
}

export function clonePaint(p: Paint): Paint {
  const copy = createPaint(p.signature, p.layoutScale, p.triangles)
  copy.pixels.set(p.pixels)
  copy.data = p.data
  copy.uvs = p.uvs
  copy.geometries = p.geometries // same coordinates: the meshes can be shared
  copy.past = [...p.past]
  copy.future = [...p.future]
  return copy
}

// Deflate, not PNG: a canvas would change the colors under partial alpha.
export async function encodePixels(pixels: Uint8Array): Promise<string> {
  const stream = new Blob([pixels.slice()]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** Fills `out`; refuses data that is not exactly that long. */
export async function decodePixels(data: string, out: Uint8Array): Promise<void> {
  const binary = atob(data)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const all = new Uint8Array(out.length)
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (length + value.length > all.length) throw new Error('paint data too long')
    all.set(value, length)
    length += value.length
  }
  if (length !== all.length) throw new Error('paint data too short')
  out.set(all)
}
