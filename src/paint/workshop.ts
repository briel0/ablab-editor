import {
  BufferGeometry, Color, DirectionalLight, HemisphereLight, LineBasicMaterial, LineSegments, PerspectiveCamera, Raycaster, Scene, SRGBColorSpace,
  Vector2, Vector3, WebGLRenderer,
} from 'three'
import type { Intersection, Mesh, MeshLambertMaterial, Texture } from 'three'
import { DPR } from '../config'
import type { SceneObject } from '../store'
import { buildAtlas, stretchAtlas } from './atlas'
import type { Atlas } from './atlas'
import { dab } from './brush'
import type { RGB } from './brush'
import { buildGrid, fill } from './fill'
import type { Grid } from './fill'
import { diff, PAINT_HISTORY_LIMIT, swap } from './history'
import { clonePaint, createPaint, paintOf, signatureOf } from './paints'
import type { Paint } from './paints'
import { baseObject, dress, meshesOf, soupOf, uvsOf } from './skin'

// The painting workshop: the selected object alone, in its own canvas. Plain
// three.js, drawing only when something changes. One renderer for the whole
// session (a new WebGL context each time the tab opens would be wasteful).

export type PaintTool = 'brush' | 'eraser' | 'bucket' | 'picker'

export interface Options {
  tool: PaintTool
  color: string
  /** Brush diameter, 1 to 40, relative to the object. */
  size: number
  mirror: boolean
}

export interface Events {
  /** May this object get a paint of its own? (the world has a limit) */
  mayPaint: () => boolean
  /** The object's pixels changed (the paint may be a new one). */
  onChange: (paint: Paint) => void
  onHistory: (canUndo: boolean, canRedo: boolean) => void
  onPick: (color: string) => void
}

export const VIEWS = { front: [0, 0], back: [Math.PI, 0], left: [-Math.PI / 2, 0], right: [Math.PI / 2, 0], top: [0, 1.55], bottom: [0, -1.55] } as const

let renderer: WebGLRenderer | null = null

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB

// Pixels of a model's texture, to read its colors (bucket and eyedropper).
const images = new WeakMap<object, ImageData>()
function imageOf(t: Texture): ImageData {
  const source = t.image as CanvasImageSource & { width: number; height: number }
  let data = images.get(source)
  if (!data) {
    const canvas = document.createElement('canvas')
    canvas.width = source.width
    canvas.height = source.height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(source, 0, 0)
    images.set(source, (data = context.getImageData(0, 0, source.width, source.height)))
  }
  return data
}

/**
 * Null when `wanted` says another opening took over while this one loaded: all
 * share one canvas, so a stale one must not even touch it.
 */
export async function openWorkshop(
  holder: HTMLElement, object: SceneObject, saved: Paint | undefined, options: () => Options, events: Events,
  wanted: () => boolean,
) {
  let existing = paintOf(object, saved)
  const layoutScale = existing?.layoutScale ?? [...object.scale]
  const root = await baseObject(object, layoutScale)
  await existing?.ready
  if (!wanted()) return null

  // Triangle soup at the size the skin was laid out, and the stretch since then.
  const meshes = meshesOf(root)
  const { positions, ranges } = soupOf(root, layoutScale)
  const laid = buildAtlas(positions)
  const k = object.scale.map((s, i) => s / layoutScale[i]) as [number, number, number]
  const atlas: Atlas = stretchAtlas(laid, positions, k)
  for (let i = 0; i < positions.length; i++) positions[i] *= k[i % 3]

  // A model that changed in the catalog: its old paint no longer fits.
  if (existing && existing.triangles !== positions.length / 9) existing = null
  let paint = existing ?? createPaint(signatureOf(object), [...layoutScale] as Paint['layoutScale'], positions.length / 9)
  paint.uvs ??= uvsOf(laid.uv, ranges)
  let registered = !!existing
  // Base colors are read from these, before the meshes get the skin.
  const originals = meshes.map((m) => ({ geometry: m.geometry, material: m.material as MeshLambertMaterial }))
  dress(root, paint)
  root.scale.set(object.scale[0], object.scale[1], object.scale[2])
  root.updateMatrixWorld(true)

  renderer ??= new WebGLRenderer()
  renderer.setPixelRatio(Math.min(DPR[1], Math.max(DPR[0], devicePixelRatio)))
  const canvas = renderer.domElement
  holder.append(canvas)
  const scene = new Scene()
  scene.background = new Color('#cfe6fb')
  scene.add(new HemisphereLight('#ffffff', '#a8a29a', 1.9))
  const sun = new DirectionalLight('#ffffff', 1.6)
  sun.position.set(20, 40, 10)
  scene.add(sun)
  scene.add(root)
  const camera = new PerspectiveCamera(35, 1, 0.05, 2000)

  // Center the object (a drawn shape or a part may not sit around the origin).
  let radius = 0
  for (let i = 0; i < positions.length; i += 3) radius = Math.max(radius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]))

  let queued = 0
  const render = () => {
    queued ||= requestAnimationFrame(() => {
      queued = 0
      renderer!.render(scene, camera)
    })
  }

  let yaw = 0.6, pitch = 0.4, distance = radius * 4.2
  const look = (y: number, p: number) => {
    yaw = y
    pitch = Math.min(1.55, Math.max(-1.55, p))
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance,
    )
    camera.lookAt(0, 0, 0)
    render()
  }

  // Mirror: a thin line where the x = 0 plane cuts the surface.
  const points: Vector3[] = []
  for (let t = 0; t < positions.length; t += 9) {
    const cut: Vector3[] = []
    for (let e = 0; e < 3; e++) {
      const a = new Vector3().fromArray(positions, t + e * 3)
      const b = new Vector3().fromArray(positions, t + ((e + 1) % 3) * 3)
      if (a.x < 0 !== b.x < 0) cut.push(a.lerp(b, a.x / (a.x - b.x)))
    }
    if (cut.length === 2) points.push(...cut)
  }
  const line = new LineSegments(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color: '#ffffff' }))
  line.visible = options().mirror
  scene.add(line)

  const ray = new Raycaster()
  const pointer = new Vector2()
  const hit = (x: number, y: number): Intersection | undefined => {
    pointer.set((x / canvas.clientWidth) * 2 - 1, -(y / canvas.clientHeight) * 2 + 1)
    ray.setFromCamera(pointer, camera)
    return ray.intersectObjects(meshes, false)[0]
  }

  const changed = () => {
    paint.texture.needsUpdate = true
    render()
  }
  /** Before any change. A shared paint is cloned, so the copies stay as they are. */
  const own = () => {
    if (registered && !paint.shared) return true
    if (!events.mayPaint()) return false
    if (paint.shared) {
      paint = clonePaint(paint)
      registered = false
      meshes.forEach((m, i) => {
        m.geometry = originals[i].geometry
        m.material = originals[i].material
      })
      dress(root, paint)
    }
    return true
  }
  const history = () => events.onHistory(paint.past.length > 0, paint.future.length > 0)
  const before = new Uint8Array(paint.pixels.length)
  const commit = () => {
    const step = diff(before, paint.pixels, atlas.size)
    if (!step) return
    paint.past.push(step)
    if (paint.past.length > PAINT_HISTORY_LIMIT) paint.past.shift()
    paint.future.length = 0
    registered = true
    events.onChange(paint)
    history()
  }

  // Object's own color under each texel, computed when first needed.
  let base: Uint8Array | null = null
  let grid: Grid | null = null
  const colors = () => {
    if (base) return base
    const out = new Uint8Array(atlas.texels.length * 3)
    grid = buildGrid(atlas)
    const color = new Color(), sample = new Color()
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), e0 = new Vector3(), e1 = new Vector3(), e2 = new Vector3()
    let t = 0
    meshes.forEach((_, m) => {
      const { geometry, material } = originals[m]
      const { uv, color: vertex } = geometry.attributes
      const image = material.map ? imageOf(material.map) : null
      const tint = vertex && material.vertexColors ? vertex : null
      // Most texels repeat the same few colors: each is converted once.
      const known = new Map<number, number>()
      for (let corner = 0; corner < ranges[m][1]; corner += 3, t++) {
        const vi = [0, 1, 2].map((j) => (geometry.index ? geometry.index.getX(corner + j) : corner + j))
        a.fromArray(positions, t * 9)
        b.fromArray(positions, t * 9 + 3)
        c.fromArray(positions, t * 9 + 6)
        e0.subVectors(b, a)
        e1.subVectors(c, a)
        const d00 = e0.dot(e0), d01 = e0.dot(e1), d11 = e1.dot(e1), det = d00 * d11 - d01 * d01 || 1
        const from = atlas.first[atlas.firstChunk[t]], to = atlas.first[atlas.firstChunk[t + 1]]
        for (let i = from; i < to; i++) {
          e2.fromArray(atlas.points, i * 3).sub(a)
          const d20 = e2.dot(e0), d21 = e2.dot(e1)
          const w1 = (d11 * d20 - d01 * d21) / det, w2 = (d00 * d21 - d01 * d20) / det
          const w0 = 1 - w1 - w2
          // Which color this texel has: a texture pixel, or a vertex color
          // (merged models: one color per triangle).
          let o = -1
          if (image && uv) {
            const u = w0 * uv.getX(vi[0]) + w1 * uv.getX(vi[1]) + w2 * uv.getX(vi[2])
            const q = w0 * uv.getY(vi[0]) + w1 * uv.getY(vi[1]) + w2 * uv.getY(vi[2])
            const x = Math.min(image.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * image.width)))
            let y = Math.min(image.height - 1, Math.max(0, Math.floor((q - Math.floor(q)) * image.height)))
            if (material.map!.flipY) y = image.height - 1 - y
            o = (y * image.width + x) * 4
          }
          const key = o >= 0 ? o : -1 - t
          let hex = known.get(key)
          if (hex === undefined) {
            color.copy(material.color)
            if (tint) color.multiply(sample.setRGB(tint.getX(vi[0]), tint.getY(vi[0]), tint.getZ(vi[0])))
            if (o >= 0) color.multiply(sample.setRGB(image!.data[o] / 255, image!.data[o + 1] / 255, image!.data[o + 2] / 255, SRGBColorSpace))
            known.set(key, (hex = color.getHex()))
          }
          out[i * 3] = hex >> 16
          out[i * 3 + 1] = (hex >> 8) & 255
          out[i * 3 + 2] = hex & 255
        }
      }
    })
    return (base = out)
  }

  /** The texel entry nearest to a point of triangle `t`. */
  const nearest = (t: number, p: Vector3) => {
    let best = -1, d = Infinity
    for (let i = atlas.first[atlas.firstChunk[t]]; i < atlas.first[atlas.firstChunk[t + 1]]; i++) {
      const dx = atlas.points[i * 3] - p.x, dy = atlas.points[i * 3 + 1] - p.y, dz = atlas.points[i * 3 + 2] - p.z
      const next = dx * dx + dy * dy + dz * dz
      if (next < d) {
        d = next
        best = i
      }
    }
    return best
  }
  const triangleOf = (h: Intersection) =>
    ranges[meshes.indexOf(h.object as Mesh)][0] / 3 + h.faceIndex!

  const bucketOrPick = (h: Intersection) => {
    const base = colors()
    const entry = nearest(triangleOf(h), h.point)
    if (entry < 0) return
    if (options().tool === 'picker') {
      const o = atlas.texels[entry] * 4
      const [data, from] = paint.pixels[o + 3] >= 128 ? [paint.pixels, o] : [base, entry * 3]
      events.onPick('#' + [0, 1, 2].map((j) => data[from + j].toString(16).padStart(2, '0')).join(''))
      return
    }
    if (!own()) return
    before.set(paint.pixels)
    const color = rgb(options().color)
    fill(atlas, grid!, paint.pixels, base, entry, color)
    if (options().mirror) {
      const mirrored = new Vector3(-h.point.x, h.point.y, h.point.z), v = new Vector3()
      let other = -1, d = atlas.texelSize * 3
      for (let t = 0; t < atlas.firstChunk.length - 1; t++) {
        const i = nearest(t, mirrored)
        if (i < 0) continue
        const next = mirrored.distanceTo(v.fromArray(atlas.points, i * 3))
        if (next < d) {
          d = next
          other = i
        }
      }
      if (other >= 0) fill(atlas, grid!, paint.pixels, base, other, color)
    }
    commit()
    changed()
  }

  const brushRadius = () => (radius * options().size) / 200
  /** Where the stroke was last, in 3D. */
  let last: number[] | null = null
  const paintAt = (x: number, y: number) => {
    const h = hit(x, y)
    if (!h?.face) return void (last = null)
    const { tool, color, mirror } = options()
    const p = h.point.toArray()
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).toArray()
    const c = tool === 'eraser' ? null : rgb(color)
    // Joined to the last point, unless the mouse jumped to another surface.
    const r = brushRadius()
    const near = last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < Math.max(r * 3, radius * 0.1)
    const from = near ? last! : p
    dab(atlas, paint.pixels, p, n, r, c, from)
    if (mirror) dab(atlas, paint.pixels, [-p[0], p[1], p[2]], [-n[0], n[1], n[2]], r, c, [-from[0], from[1], from[2]])
    last = p
  }

  /** Points along the mouse path, close enough to follow a curved surface. */
  const stroke = (x0: number, y0: number, x1: number, y1: number) => {
    const perUnit = canvas.clientHeight / (2 * distance * Math.tan((camera.fov * Math.PI) / 360))
    const count = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(6, brushRadius() * perUnit * 0.8))
    for (let i = 1; i <= count; i++) paintAt(x0 + ((x1 - x0) * i) / count, y0 + ((y1 - y0) * i) / count)
  }

  let drag: { mode: 'paint' | 'orbit'; x: number; y: number } | null = null
  // The mouse can report many moves per frame: they are painted once per frame.
  let moves: [number, number][] = []
  const flush = () => {
    if (!moves.length) return
    for (const [x, y] of moves) {
      if (drag?.mode !== 'paint') break
      stroke(drag.x, drag.y, x, y)
      drag.x = x
      drag.y = y
    }
    moves = []
    changed()
  }
  const down = (e: PointerEvent) => {
    if (drag || (e.button !== 0 && e.button !== 2)) return
    const h = e.button === 0 ? hit(e.offsetX, e.offsetY) : undefined
    const { tool } = options()
    if (h && (tool === 'bucket' || tool === 'picker')) return bucketOrPick(h)
    if (h && !own()) return
    canvas.setPointerCapture(e.pointerId)
    drag = { mode: h ? 'paint' : 'orbit', x: e.offsetX, y: e.offsetY }
    if (!h) return
    before.set(paint.pixels)
    last = null
    paintAt(e.offsetX, e.offsetY)
    changed()
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    if (drag.mode === 'orbit') {
      look(yaw - (e.offsetX - drag.x) * 0.01, pitch + (e.offsetY - drag.y) * 0.01)
      drag.x = e.offsetX
      drag.y = e.offsetY
      return
    }
    if (!moves.length) requestAnimationFrame(flush)
    moves.push([e.offsetX, e.offsetY])
  }
  const up = () => {
    if (!drag) return
    flush()
    if (drag.mode === 'paint') commit()
    drag = null
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    distance = Math.min(radius * 8, Math.max(radius * 1.3, distance * (e.deltaY > 0 ? 1.1 : 0.9)))
    look(yaw, pitch)
  }
  const menu = (e: Event) => e.preventDefault()
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('contextmenu', menu)

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = holder
    if (!w || !h) return
    renderer!.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer!.render(scene, camera) // at once: resizing clears the canvas
  })
  resize.observe(holder)
  look(yaw, pitch)
  history()

  const step = (back: boolean) => {
    if (drag || !(back ? paint.past : paint.future).length || !own()) return
    const [from, to] = back ? [paint.past, paint.future] : [paint.future, paint.past]
    to.push(swap(paint.pixels, atlas.size, from.pop()!))
    registered = true
    events.onChange(paint)
    changed()
    history()
  }

  return {
    undo: () => step(true),
    redo: () => step(false),
    clear() {
      if (!own()) return
      before.set(paint.pixels)
      paint.pixels.fill(0)
      commit()
      changed()
    },
    view(name: keyof typeof VIEWS) {
      look(VIEWS[name][0], VIEWS[name][1])
    },
    setMirror(on: boolean) {
      line.visible = on
      render()
    },
    close() {
      up()
      resize.disconnect()
      cancelAnimationFrame(queued)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('contextmenu', menu)
      canvas.remove()
      line.geometry.dispose()
      line.material.dispose()
    },
  }
}

export type Workshop = NonNullable<Awaited<ReturnType<typeof openWorkshop>>>
