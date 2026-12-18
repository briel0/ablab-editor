import type { Atlas } from './atlas'
import type { RGB } from './brush'

// The bucket: spreads from the clicked texel over the surface while the color
// stays the same, and stops at sharp edges (so on a block it fills one face).
// Neighbours are found in 3D, so it crosses the patches of the skin.

const EDGE_COS = Math.cos((50 * Math.PI) / 180)

export interface Grid {
  /** Triangle of each texel entry. */
  triangle: Uint32Array
  /** 1 + the entry at each texel of the skin (0 = empty). */
  owner: Int32Array
  /**
   * Entries at the border of a patch, by 3D cell: only those can have
   * neighbours elsewhere in the skin.
   */
  cells: Map<number, number[]>
  border: Uint8Array
  cell: number
}

const keyOf = (x: number, y: number, z: number) => (x + 4096) * 67108864 + (y + 4096) * 8192 + (z + 4096)

export function buildGrid(a: Atlas): Grid {
  const { size, texels, points } = a
  const triangle = new Uint32Array(texels.length)
  for (let t = 0; t < a.firstChunk.length - 1; t++)
    triangle.fill(t, a.first[a.firstChunk[t]], a.first[a.firstChunk[t + 1]])
  const owner = new Int32Array(size * size)
  for (let i = 0; i < texels.length; i++) owner[texels[i]] = i + 1
  const cell = a.texelSize * 1.8
  const cells = new Map<number, number[]>()
  const border = new Uint8Array(texels.length)
  for (let i = 0; i < texels.length; i++) {
    const p = texels[i]
    if (owner[p - 1] && owner[p + 1] && owner[p - size] && owner[p + size]) continue
    border[i] = 1
    const key = keyOf(Math.floor(points[i * 3] / cell), Math.floor(points[i * 3 + 1] / cell), Math.floor(points[i * 3 + 2] / cell))
    const list = cells.get(key)
    if (list) list.push(i)
    else cells.set(key, [i])
  }
  return { triangle, owner, cells, border, cell }
}

/**
 * `base` is the object's own color under each texel entry (3 bytes), `start`
 * the entry clicked.
 */
export function fill(a: Atlas, grid: Grid, pixels: Uint8Array, base: Uint8Array, start: number, color: RGB) {
  const { points, texels, normals, size } = a
  const { triangle, owner, cells, border, cell } = grid
  // Read the colors as they were before filling.
  const was = pixels.slice()
  const same = (i: number, j: number) => {
    const x = texels[i] * 4, y = texels[j] * 4
    const painted = was[x + 3] >= 128
    if (painted !== was[y + 3] >= 128) return false
    // Between neighbours, so the soft gradients of a model don't stop it.
    if (painted) return Math.abs(was[x] - was[y]) + Math.abs(was[x + 1] - was[y + 1]) + Math.abs(was[x + 2] - was[y + 2]) <= 18
    const m = i * 3, n = j * 3
    return Math.abs(base[m] - base[n]) + Math.abs(base[m + 1] - base[n + 1]) + Math.abs(base[m + 2] - base[n + 2]) <= 18
  }
  const seen = new Uint8Array(texels.length)
  const put = (i: number) => {
    const o = texels[i] * 4
    const k = was[o + 3] < 128 ? was[o + 3] / 255 : 0 // soft edge of a stroke: stays on top
    for (let c = 0; c < 3; c++) pixels[o + c] = was[o + c] * k + color[c] * (1 - k)
    pixels[o + 3] = 255
  }
  const queue = new Int32Array(texels.length)
  let length = 0
  const push = (i: number) => {
    seen[i] = 1
    queue[length++] = i
    put(i)
  }
  push(start)
  const reach2 = cell * cell
  const visit = (i: number, j: number) => {
    if (seen[j]) return
    const dx = points[j * 3] - points[i * 3], dy = points[j * 3 + 1] - points[i * 3 + 1], dz = points[j * 3 + 2] - points[i * 3 + 2]
    if (dx * dx + dy * dy + dz * dz > reach2) return
    const n = triangle[i] * 3, m = triangle[j] * 3
    if (n !== m && normals[n] * normals[m] + normals[n + 1] * normals[m + 1] + normals[n + 2] * normals[m + 2] < EDGE_COS) return
    if (same(i, j)) return push(j)
    const alpha = was[texels[j] * 4 + 3]
    if (alpha > 0 && alpha < 255) {
      seen[j] = 1
      put(j) // the half-painted rim of a stroke: no halo left
    }
  }
  for (let head = 0; head < length; head++) {
    const i = queue[head]
    const p = texels[i]
    if (owner[p - 1]) visit(i, owner[p - 1] - 1)
    if (owner[p + 1]) visit(i, owner[p + 1] - 1)
    if (owner[p - size]) visit(i, owner[p - size] - 1)
    if (owner[p + size]) visit(i, owner[p + size] - 1)
    if (!border[i]) continue
    const cx = Math.floor(points[i * 3] / cell), cy = Math.floor(points[i * 3 + 1] / cell), cz = Math.floor(points[i * 3 + 2] / cell)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = cells.get(keyOf(cx + dx, cy + dy, cz + dz))
          if (list) for (let k = 0; k < list.length; k++) visit(i, list[k])
        }
  }
}
