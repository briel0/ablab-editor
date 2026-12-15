import { ExtrudeGeometry, Shape, ShapeUtils, Vector2 } from 'three'
import type { BufferGeometry } from 'three'

/** A sketch outline point on the ground plane: [x, z]. */
export type P2 = [number, number]

export const SKETCH_MAX_POINTS = 64

// Drawn shapes are stored normalized to a unit square ([-0.5, 0.5] in x/z,
// height 1), like the other Parts; the object's scale holds the real size.
// So handles, size fields and readouts work with no special cases.
const cache = new Map<string, BufferGeometry>()

export function sketchGeometry(points: P2[]): BufferGeometry {
  const key = points.join(';')
  let g = cache.get(key)
  if (!g) {
    // Shape lives in XY; extrude along +Z, then turn Z into Y.
    // (x, s, e) -> rotateX(-90°) -> (x, e, -s), so s = -z keeps z.
    const shape = new Shape(points.map(([x, z]) => new Vector2(x, -z)))
    g = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 })
    g.rotateX(-Math.PI / 2)
    g.translate(0, -0.5, 0)
    cache.set(key, g)
  }
  return g
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4

/** World outline -> unit points + center + footprint size. */
export function normalizeSketch(pts: { x: number; z: number }[]) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const p of pts) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  const w = maxX - minX, d = maxZ - minZ
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
  const points: P2[] = pts.map((p) => [r4((p.x - cx) / w), r4((p.z - cz) / d)])
  return { points, cx, cz, w, d }
}

function segmentsCross(a: P2, b: P2, c: P2, d: P2) {
  const o = (p: P2, q: P2, r: P2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  return o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0
}

/** Why an outline can't become a shape, in kid words; null when it's fine. */
export function sketchProblem(pts: { x: number; z: number }[]): string | null {
  if (pts.length < 3) return 'Marque pelo menos 3 pontos pra fechar a forma.'
  const p: P2[] = pts.map((v) => [v.x, v.z])
  const n = p.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue // neighbours share a point
      if (segmentsCross(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]))
        return 'As linhas se cruzaram! Apague pontos com Backspace e tente de novo.'
    }
  }
  const area = Math.abs(ShapeUtils.area(p.map(([x, z]) => new Vector2(x, z))))
  const { w, d } = normalizeSketch(pts)
  if (area < 0.05 || w < 0.1 || d < 0.1) return 'A forma ficou fininha demais. Abra mais os pontos.'
  return null
}

/** Validates unit points read from a saved file. */
export function validUnitPoints(v: unknown): v is P2[] {
  return (
    Array.isArray(v) &&
    v.length >= 3 &&
    v.length <= SKETCH_MAX_POINTS &&
    v.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 0.51),
    )
  )
}
