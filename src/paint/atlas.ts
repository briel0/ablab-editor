import { SKIN_SIZE } from './size'

// The "skin" of a painted object: its triangles are grouped into nearly flat
// patches, each patch is laid flat and packed into one square texture, and
// every texel remembers where it sits in 3D. The brush then works in 3D
// (brush.ts), so strokes cross edges and patches without seams.
// Saved paint only keeps the pixels: opening it lays the skin out again, so
// changing how this places the patches scrambles the paint kids saved
// (tests/paint.test.ts holds a fingerprint of it).
// Pure math, no three.js: positions are a triangle soup (9 numbers per
// triangle) at the object's real size.

export { SKIN_SIZE }
/** Empty texels around each patch, so neighbours never bleed into it. */
const PAD = 2
/** Texels of a triangle are grouped in squares this wide, so the brush can skip far ones. */
const TILE = 16
/** A patch takes triangles up to this angle from its first one. */
const PATCH_COS = Math.cos((50 * Math.PI) / 180)

export interface Atlas {
  size: number
  /** Texture coordinates, 2 per vertex, in the order of the positions. */
  uv: Float32Array
  /** Triangle normals, 3 per triangle. */
  normals: Float32Array
  /**
   * Each triangle's texels come in chunks: those of triangle i are
   * [firstChunk[i], firstChunk[i + 1]), and chunk c holds the entries
   * [first[c], first[c + 1]) of `texels` and `points`.
   */
  firstChunk: Uint32Array
  first: Uint32Array
  /** Bounding sphere per chunk: x, y, z, radius. */
  spheres: Float32Array
  texels: Uint32Array
  /** 3D position of each entry of `texels`. */
  points: Float32Array
  /** World size of one texel. */
  texelSize: number
  patches: number
}

interface Patch {
  tris: number[]
  /** Flat coordinates, 6 per triangle, starting at (0, 0). */
  flat: number[]
  w: number
  h: number
  x: number
  y: number
}

/** A triangle laid on a patch's plane: u0, v0, u1, v1, u2, v2. */
type Flat = number[]

/** Whether two flat triangles cover some common area (touching is not). */
function overlaps(a: Flat, b: Flat): boolean {
  for (let axis = 0; axis < 2; axis++) if (
    Math.max(a[axis], a[axis + 2], a[axis + 4]) <= Math.min(b[axis], b[axis + 2], b[axis + 4]) + 1e-5 ||
    Math.max(b[axis], b[axis + 2], b[axis + 4]) <= Math.min(a[axis], a[axis + 2], a[axis + 4]) + 1e-5
  ) return false
  // Separating axis: the normal of any edge of either triangle.
  for (const t of [a, b])
    for (let i = 0; i < 6; i += 2) {
      const j = (i + 2) % 6
      const x = t[j + 1] - t[i + 1], y = t[i] - t[j]
      const len = Math.hypot(x, y)
      if (!len) continue
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity
      for (let k = 0; k < 6; k += 2) {
        const p = (a[k] * x + a[k + 1] * y) / len, q = (b[k] * x + b[k + 1] * y) / len
        minA = Math.min(minA, p); maxA = Math.max(maxA, p)
        minB = Math.min(minB, q); maxB = Math.max(maxB, q)
      }
      if (maxA <= minB + 1e-5 || maxB <= minA + 1e-5) return false
    }
  return true
}

function triangleNormals(pos: ArrayLike<number>, count: number) {
  const normals = new Float32Array(count * 3)
  const area = new Float32Array(count)
  for (let t = 0; t < count; t++) {
    const o = t * 9
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2]
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx
    const len = Math.hypot(x, y, z)
    area[t] = len / 2
    if (len > 0) normals.set([x / len, y / len, z / len], t * 3)
  }
  return { normals, area }
}

function makePatches(pos: ArrayLike<number>, count: number, normals: Float32Array, area: Float32Array): Patch[] {
  // Triangles are neighbours when they share an edge (vertices welded by position).
  const ids = new Map<string, number>()
  const vertex = new Uint32Array(count * 3)
  for (let v = 0; v < count * 3; v++) {
    const key = `${Math.round(pos[v * 3] * 1e4)},${Math.round(pos[v * 3 + 1] * 1e4)},${Math.round(pos[v * 3 + 2] * 1e4)}`
    let id = ids.get(key)
    if (id === undefined) ids.set(key, (id = ids.size))
    vertex[v] = id
  }
  const edges = new Map<string, number[]>()
  const edgeKey = (t: number, e: number) => {
    const a = vertex[t * 3 + e], b = vertex[t * 3 + ((e + 1) % 3)]
    return a < b ? `${a}_${b}` : `${b}_${a}`
  }
  for (let t = 0; t < count; t++)
    for (let e = 0; e < 3; e++) {
      const key = edgeKey(t, e)
      const list = edges.get(key)
      if (list) list.push(t)
      else edges.set(key, [t])
    }

  const done = new Uint8Array(count)
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => area[b] - area[a])
  const patches: Patch[] = []
  for (const seed of order) {
    if (done[seed] || area[seed] === 0) continue
    const nx = normals[seed * 3], ny = normals[seed * 3 + 1], nz = normals[seed * 3 + 2]
    // Two axes on the plane of the first triangle.
    let ux = Math.abs(ny) < 0.9 ? nz : 0, uy = Math.abs(ny) < 0.9 ? 0 : -nz, uz = Math.abs(ny) < 0.9 ? -nx : ny
    const len = Math.hypot(ux, uy, uz)
    ux /= len; uy /= len; uz /= len
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux
    const project = (t: number): Flat => {
      const f = [0, 0, 0, 0, 0, 0]
      for (let k = 0; k < 3; k++) {
        const o = t * 9 + k * 3
        f[k * 2] = pos[o] * ux + pos[o + 1] * uy + pos[o + 2] * uz
        f[k * 2 + 1] = pos[o] * vx + pos[o + 1] * vy + pos[o + 2] * vz
      }
      return f
    }
    const tris = [seed]
    const laid = [project(seed)]
    done[seed] = 1
    for (let i = 0; i < tris.length; i++)
      for (let e = 0; e < 3; e++)
        for (const n of edges.get(edgeKey(tris[i], e))!) {
          if (done[n] || normals[n * 3] * nx + normals[n * 3 + 1] * ny + normals[n * 3 + 2] * nz < PATCH_COS) continue
          // A second layer (a tent flap over another) would share texels.
          const f = project(n)
          if (laid.some((other) => overlaps(f, other))) continue
          done[n] = 1
          tris.push(n)
          laid.push(f)
        }
    const flat = laid.flat()
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity
    for (let i = 0; i < flat.length; i += 2) {
      minU = Math.min(minU, flat[i]); maxU = Math.max(maxU, flat[i])
      minV = Math.min(minV, flat[i + 1]); maxV = Math.max(maxV, flat[i + 1])
    }
    // Lay every patch wider than tall: the rows pack tighter.
    const turn = maxV - minV > maxU - minU
    for (let i = 0; i < flat.length; i += 2) {
      const u = flat[i] - minU, v = flat[i + 1] - minV
      flat[i] = turn ? v : u
      flat[i + 1] = turn ? maxU - minU - u : v
    }
    patches.push({
      tris, flat, x: 0, y: 0,
      w: turn ? maxV - minV : maxU - minU,
      h: turn ? maxU - minU : maxV - minV,
    })
  }
  return patches.sort((a, b) => b.h - a.h)
}

/** Places the patches in rows at `scale` texels per unit. False = too big. */
function pack(patches: Patch[], scale: number, size: number): boolean {
  let x = 0, y = 0, row = 0
  for (const p of patches) {
    const w = Math.ceil(p.w * scale) + PAD * 2, h = Math.ceil(p.h * scale) + PAD * 2
    if (w > size) return false
    if (x + w > size) {
      x = 0
      y += row
      row = 0
    }
    if (y + h > size) return false
    p.x = x + PAD
    p.y = y + PAD
    x += w
    row = Math.max(row, h)
  }
  return true
}

export function buildAtlas(pos: ArrayLike<number>, size = SKIN_SIZE): Atlas {
  const count = pos.length / 9
  const { normals, area } = triangleNormals(pos, count)
  const patches = makePatches(pos, count, normals, area)

  // Largest scale at which everything still fits.
  const total = area.reduce((s, a) => s + a, 0)
  let lo = 0, hi = size / Math.sqrt(total || 1) * 2
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (pack(patches, mid, size)) lo = mid
    else hi = mid
  }
  if (!lo) throw new Error('too many patches for the skin')
  pack(patches, lo, size)

  const uv = new Float32Array(count * 6)
  const px = new Float32Array(count * 6)
  for (const p of patches)
    p.tris.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const x = p.x + p.flat[i * 6 + k * 2] * lo, y = p.y + p.flat[i * 6 + k * 2 + 1] * lo
        px[t * 6 + k * 2] = x
        px[t * 6 + k * 2 + 1] = y
        uv[t * 6 + k * 2] = x / size
        uv[t * 6 + k * 2 + 1] = y / size
      }
    })

  // Which texels belong to each triangle: first the ones inside it, then a
  // margin outside, taken only where no other triangle is (texture filtering
  // reads there at the patch borders).
  const taken = new Uint8Array(size * size)
  const lists: number[][] = Array.from({ length: count }, () => [])
  const at: number[][] = Array.from({ length: count }, () => [])
  for (const margin of [0, 1.5])
    for (let t = 0; t < count; t++) {
      if (area[t] === 0) continue
      const o = t * 6
      const x0 = px[o], y0 = px[o + 1], x1 = px[o + 2], y1 = px[o + 3], x2 = px[o + 4], y2 = px[o + 5]
      const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
      if (Math.abs(det) < 1e-9) continue
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2) - margin))
      const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2) + margin))
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2) - margin))
      const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2) + margin))
      for (let y = minY; y <= maxY; y++)
        for (let x = minX; x <= maxX; x++) {
          const i = y * size + x
          if (taken[i]) continue
          let a = ((y1 - y2) * (x + 0.5 - x2) + (x2 - x1) * (y + 0.5 - y2)) / det
          let b = ((y2 - y0) * (x + 0.5 - x2) + (x0 - x2) * (y + 0.5 - y2)) / det
          let c = 1 - a - b
          if (a < -1e-4 || b < -1e-4 || c < -1e-4) {
            if (!margin) continue
            a = Math.max(0, a); b = Math.max(0, b); c = Math.max(0, c)
            const sum = a + b + c
            a /= sum; b /= sum; c /= sum
            const dx = a * x0 + b * x1 + c * x2 - (x + 0.5), dy = a * y0 + b * y1 + c * y2 - (y + 0.5)
            if (dx * dx + dy * dy > margin * margin * 4) continue
          }
          taken[i] = 1
          lists[t].push(i)
          const q = t * 9
          at[t].push(
            a * pos[q] + b * pos[q + 3] + c * pos[q + 6],
            a * pos[q + 1] + b * pos[q + 4] + c * pos[q + 7],
            a * pos[q + 2] + b * pos[q + 5] + c * pos[q + 8],
          )
        }
    }

  let total3 = 0
  for (const list of lists) total3 += list.length
  const texels = new Uint32Array(total3)
  const points = new Float32Array(total3 * 3)
  const firstChunk = new Uint32Array(count + 1)
  const first = [0]
  const spheres: number[] = []
  let n = 0
  for (let t = 0; t < count; t++) {
    const list = lists[t]
    const tile = (i: number) => Math.floor(Math.floor(list[i] / size) / TILE) * size + Math.floor((list[i] % size) / TILE)
    const order = list.map((_, i) => i).sort((a, b) => tile(a) - tile(b))
    for (let from = 0, to = 0; from < order.length; from = to) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
      for (; to < order.length && tile(order[to]) === tile(order[from]); to++, n++) {
        texels[n] = list[order[to]]
        for (let k = 0; k < 3; k++) {
          const value = at[t][order[to] * 3 + k]
          points[n * 3 + k] = value
          min[k] = Math.min(min[k], value)
          max[k] = Math.max(max[k], value)
        }
      }
      first.push(n)
      spheres.push(
        (min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2,
        Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2,
      )
    }
    firstChunk[t + 1] = first.length - 1
  }
  return {
    size, uv, normals, firstChunk, first: Uint32Array.from(first), spheres: Float32Array.from(spheres),
    texels, points, texelSize: 1 / lo, patches: patches.length,
  }
}

/**
 * The same layout on a resized object (paint stretches with it): `k` is the
 * new size over the size the atlas was built at.
 */
export function stretchAtlas(a: Atlas, positions: ArrayLike<number>, k: [number, number, number]): Atlas {
  if (k[0] === 1 && k[1] === 1 && k[2] === 1) return a
  const points = a.points.map((v, i) => v * k[i % 3])
  const { normals } = triangleNormals(positions.length ? Array.from(positions, (v, i) => v * k[i % 3]) : [], positions.length / 9)
  const spheres = new Float32Array(a.spheres.length)
  for (let c = 0; c < a.first.length - 1; c++) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (let i = a.first[c] * 3; i < a.first[c + 1] * 3; i++) {
      min[i % 3] = Math.min(min[i % 3], points[i])
      max[i % 3] = Math.max(max[i % 3], points[i])
    }
    spheres.set([
      (min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2,
      Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2,
    ], c * 4)
  }
  return { ...a, points, normals, spheres, texelSize: a.texelSize * Math.cbrt(k[0] * k[1] * k[2]) }
}
