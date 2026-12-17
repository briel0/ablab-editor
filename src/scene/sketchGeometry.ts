import { ExtrudeGeometry, Shape, ShapeUtils, Vector2 } from 'three'
import type { BufferGeometry } from 'three'

/** A sketch outline point on the ground plane: [x, z]. */
export type P2 = [number, number]

export const SKETCH_MAX_POINTS = 64

// Drawn shapes are stored normalized to a unit square ([-0.5, 0.5] in x/z,
// height 1), like the other Parts; the object's scale holds the real size.
// So handles, size fields and readouts work with no special cases.
const cache = new Map<string, BufferGeometry>()

/** Corner rounding levels offered to kids (fraction of the shorter side). */
export const ROUND_LEVELS = [
  { value: 0, label: 'Retos' },
  { value: 0.35, label: 'Pouco' },
  { value: 0.7, label: 'Médio' },
  { value: 1, label: 'Muito' },
] as const

// Each arc step turns at most this much, so the curve looks smooth and the
// "Com arestas" view (30° threshold) draws no lines across it.
const ARC_STEP = (12 * Math.PI) / 180
const ARC_STEP_MAX = (25 * Math.PI) / 180
// An extruded outline of N points is about 4N triangles (sides + top and
// bottom): 700 keeps any drawn shape under the 3000-triangle budget.
const MAX_OUTLINE = 700

/**
 * Rounds every corner with a curve that starts and ends `round` × half the
 * shorter neighbouring side away from it (1 = curves meet mid-side, so a
 * square becomes a circle). `aspect` (width / depth of the object) makes the
 * curves round in the real proportions instead of the unit square's.
 */
function roundOutline(points: P2[], round: number, aspect: number): P2[] {
  const q = points.map(([x, z]): P2 => [x * aspect, z])
  const n = q.length
  // First pass: where each curve starts and ends, and how much it turns.
  const corners = q.map((p, i) => {
    const a = q[(i + n - 1) % n], b = q[(i + 1) % n]
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1])
    const t = (round * Math.min(da, db)) / 2
    if (t < 1e-6) return { p, turn: 0, p1: p, p2: p }
    const p1: P2 = [p[0] + ((a[0] - p[0]) * t) / da, p[1] + ((a[1] - p[1]) * t) / da]
    const p2: P2 = [p[0] + ((b[0] - p[0]) * t) / db, p[1] + ((b[1] - p[1]) * t) / db]
    const cos = ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (da * db)
    return { p, turn: Math.acos(Math.min(1, Math.max(-1, cos))), p1, p2 }
  })
  // Many sharp corners (a 32-point star) would pass the triangle budget:
  // then every curve gets fewer, wider steps, never past ARC_STEP_MAX.
  const stepsFor = (step: number) => corners.map((c) => (c.turn ? Math.max(2, Math.ceil(c.turn / step)) : 0))
  let steps = stepsFor(ARC_STEP)
  const total = (s: number[]) => s.reduce((sum, k) => sum + (k ? k + 1 : 1), 0)
  if (total(steps) > MAX_OUTLINE) steps = stepsFor(Math.min(ARC_STEP_MAX, (ARC_STEP * total(steps)) / MAX_OUTLINE))

  const out: P2[] = []
  const push = (x: number, z: number) => {
    const last = out[out.length - 1]
    if (!last || Math.hypot(last[0] - x, last[1] - z) > 1e-6) out.push([x, z])
  }
  corners.forEach(({ p, p1, p2 }, i) => {
    if (!steps[i]) return push(p[0], p[1])
    // Quadratic curve p1 -> p2 pulled toward the corner; both legs are the
    // same length, so it bends evenly.
    for (let k = 0; k <= steps[i]; k++) {
      const s = k / steps[i], u = 1 - s
      push(u * u * p1[0] + 2 * u * s * p[0] + s * s * p2[0], u * u * p1[1] + 2 * u * s * p[1] + s * s * p2[1])
    }
  })
  const first = out[0], last = out[out.length - 1]
  if (out.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) out.pop()
  return out.map(([x, z]): P2 => [x / aspect, z])
}

export function sketchGeometry(points: P2[], round = 0, aspect = 1): BufferGeometry {
  // Sharp shapes ignore the aspect, so stretching them never makes new geometry.
  const a = round > 0 ? Math.round(aspect * 100) / 100 : 1
  const key = `${points.join(';')}|${round}|${a}`
  let g = cache.get(key)
  if (!g) {
    const outline = round > 0 ? roundOutline(points, round, a) : points
    // Shape lives in XY; extrude along +Z, then turn Z into Y.
    // (x, s, e) -> rotateX(-90°) -> (x, e, -s), so s = -z keeps z.
    const shape = new Shape(outline.map(([x, z]) => new Vector2(x, -z)))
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
