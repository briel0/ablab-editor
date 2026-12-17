import { ExtrudeGeometry, Path, Shape, ShapeGeometry, ShapeUtils, Vector2 } from 'three'
import type { BufferGeometry } from 'three'
import { dropEdges } from './edges'
import { t } from '../i18n'

/** A sketch point on the drawing plane: [x, z]. */
export type P2 = [number, number]
/** A closed outline (first point not repeated). */
export type Ring = P2[]
/**
 * What a sketch became after joining and cutting its shapes: one or more
 * separate pieces, each an outer ring followed by its holes.
 * Same layout as polygon-clipping's MultiPolygon.
 */
export type Profile = Ring[][]

/** Points in one outline drawn with Linhas. */
export const SKETCH_MAX_POINTS = 64
/** Points in a whole sketch (all pieces and holes), before rounding. */
export const PROFILE_MAX_POINTS = 256
export const PROFILE_MAX_PIECES = 16

// Drawn shapes are stored normalized to a unit square ([-0.5, 0.5] in x/z,
// height 1), like the other Parts; the object's scale holds the real size.
// So handles, size fields and readouts work with no special cases.
const cache = new Map<string, BufferGeometry>()

/** Corner rounding levels offered to kids (fraction of the shorter side). */
export const ROUND_LEVELS = [
  { value: 0, get label() { return t('Retos') } },
  { value: 0.35, get label() { return t('Pouco') } },
  { value: 0.7, get label() { return t('Médio') } },
  { value: 1, get label() { return t('Muito') } },
] as const

// Each arc step turns at most this much, so the curve looks smooth and the
// "Com arestas" view (30° threshold) draws no lines across it.
const ARC_STEP = (12 * Math.PI) / 180
// Corners that already turn this little (a circle's) are left alone.
const SMOOTH_TURN = (20 * Math.PI) / 180
// An extruded outline of N points is about 4N triangles (sides + top and
// bottom): 700 keeps any drawn shape under the 3000-triangle budget.
const MAX_OUTLINE = 700

/** Old files kept one outline in `points`; newer ones a whole `profile`. */
export function profileOf(o: { points?: Ring; profile?: Profile }): Profile | null {
  return o.profile ?? (o.points ? [[o.points]] : null)
}

/**
 * Rounds every corner with a curve that starts and ends `round` × half the
 * shorter neighbouring side away from it (1 = curves meet mid-side, so a
 * square becomes a circle). `aspect` (width / depth of the object) makes the
 * curves round in the real proportions instead of the unit square's.
 * All rings share one point budget.
 */
function roundRings(rings: Ring[], round: number, aspect: number): Ring[] {
  const all = rings.map((ring) => {
    const q = ring.map(([x, z]): P2 => [x * aspect, z])
    const n = q.length
    return q.map((p, i) => {
      const a = q[(i + n - 1) % n], b = q[(i + 1) % n]
      const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1])
      const t = (round * Math.min(da, db)) / 2
      const cos = da && db ? ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (da * db) : 1
      const turn = Math.acos(Math.min(1, Math.max(-1, cos)))
      if (t < 1e-6 || turn < SMOOTH_TURN) return { p, turn: 0, p1: p, p2: p }
      const p1: P2 = [p[0] + ((a[0] - p[0]) * t) / da, p[1] + ((a[1] - p[1]) * t) / da]
      const p2: P2 = [p[0] + ((b[0] - p[0]) * t) / db, p[1] + ((b[1] - p[1]) * t) / db]
      return { p, turn, p1, p2 }
    })
  })
  // Many sharp corners (stars, a sketch at its 256-point limit) would pass
  // the triangle budget: then every curve gets fewer, wider steps, down to
  // one (a straight chamfer). Only such extreme sketches get there.
  const corners = all.flat()
  const stepsFor = (step: number) => corners.map((c) => (c.turn ? Math.ceil(c.turn / step) : 0))
  const total = (s: number[]) => s.reduce((sum, k) => sum + (k ? k + 1 : 1), 0)
  let step = ARC_STEP
  let steps = stepsFor(step)
  while (total(steps) > MAX_OUTLINE && steps.some((k) => k > 1)) steps = stepsFor((step *= 1.15))

  let c = 0
  return all.map((ring) => {
    const out: P2[] = []
    const push = (x: number, z: number) => {
      const last = out[out.length - 1]
      if (!last || Math.hypot(last[0] - x, last[1] - z) > 1e-6) out.push([x, z])
    }
    for (const { p, p1, p2 } of ring) {
      const k = steps[c++]
      if (!k) {
        push(p[0], p[1])
        continue
      }
      // Quadratic curve p1 -> p2 pulled toward the corner; both legs are the
      // same length, so it bends evenly.
      for (let j = 0; j <= k; j++) {
        const s = j / k, u = 1 - s
        push(u * u * p1[0] + 2 * u * s * p[0] + s * s * p2[0], u * u * p1[1] + 2 * u * s * p[1] + s * s * p2[1])
      }
    }
    const first = out[0], last = out[out.length - 1]
    if (out.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) out.pop()
    return out.map(([x, z]): P2 => [x / aspect, z])
  })
}

// Shapes live in XY with y = -z; after rotateX(-90°) they lie on the ground
// with z kept: (x, s, e) -> (x, e, -s).
function toShapes(profile: Profile): Shape[] {
  return profile.map(([outer, ...holes]) => {
    const shape = new Shape(outer.map(([x, z]) => new Vector2(x, -z)))
    shape.holes = holes.map((h) => new Path(h.map(([x, z]) => new Vector2(x, -z))))
    return shape
  })
}

// Sharp shapes ignore the aspect, so stretching them never makes new geometry.
const roundedAspect = (round: number, aspect: number) => (round > 0 ? Math.round(aspect * 100) / 100 : 1)

export const sketchKey = (profile: Profile, round = 0, aspect = 1) =>
  `${JSON.stringify(profile)}|${round}|${roundedAspect(round, aspect)}`

/**
 * Frees every cached geometry no object uses any more (deleted shapes, old
 * sizes of a stretched rounded shape), with its edge lines. Without this they
 * stay in memory until the page reloads; school PCs have 4 GB for everything.
 * A geometry freed while something still shows it is just uploaded again.
 */
export function sweepSketchGeometries(inUse: Set<string>) {
  for (const [key, g] of cache) {
    if (inUse.has(key)) continue
    cache.delete(key)
    dropEdges(g)
    g.dispose()
  }
}

export function sketchGeometry(profile: Profile, round = 0, aspect = 1): BufferGeometry {
  const a = roundedAspect(round, aspect)
  const key = sketchKey(profile, round, aspect)
  let g = cache.get(key)
  if (!g) {
    let shaped = profile
    if (round > 0) {
      const rounded = roundRings(profile.flat(), round, a)
      let i = 0
      shaped = profile.map((piece) => piece.map(() => rounded[i++]))
    }
    g = new ExtrudeGeometry(toShapes(shaped), { depth: 1, bevelEnabled: false, curveSegments: 1 })
    g.rotateX(-Math.PI / 2)
    g.translate(0, -0.5, 0)
    cache.set(key, g)
  }
  return g
}

/** Flat filled preview of a sketch in world units (y = 0). */
export function flatGeometry(profile: Profile): BufferGeometry {
  const g = new ShapeGeometry(toShapes(profile), 1)
  g.rotateX(-Math.PI / 2)
  return g
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4

/** World profile -> unit profile + center + footprint size. */
export function normalizeProfile(profile: Profile) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const piece of profile) {
    for (const [x, z] of piece[0]) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minZ = Math.min(minZ, z)
      maxZ = Math.max(maxZ, z)
    }
  }
  const w = maxX - minX, d = maxZ - minZ
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
  const unit: Profile = profile.map((piece) => piece.map((ring) => ring.map(([x, z]): P2 => [r4((x - cx) / w), r4((z - cz) / d)])))
  return { profile: unit, cx, cz, w, d }
}

export const profilePoints = (p: Profile) => p.reduce((n, piece) => n + piece.reduce((m, r) => m + r.length, 0), 0)

function segmentsCross(a: P2, b: P2, c: P2, d: P2) {
  const o = (p: P2, q: P2, r: P2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  return o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0
}

/** Why one drawn outline can't join the sketch, in kid words; null when fine. */
export function sketchProblem(pts: { x: number; z: number }[]): string | null {
  if (pts.length < 3) return t('Marque pelo menos 3 pontos pra fechar a forma.')
  const p: P2[] = pts.map((v) => [v.x, v.z])
  const n = p.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue // neighbours share a point
      if (segmentsCross(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]))
        return t('As linhas se cruzaram! Apague pontos com Backspace e tente de novo.')
    }
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const [x, z] of p) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z)
    maxZ = Math.max(maxZ, z)
  }
  const area = Math.abs(ShapeUtils.area(p.map(([x, z]) => new Vector2(x, z))))
  if (area < 0.05 || maxX - minX < 0.1 || maxZ - minZ < 0.1) return t('A forma ficou fininha demais. Abra mais os pontos.')
  return null
}

const validRing = (v: unknown, max: number): v is Ring =>
  Array.isArray(v) &&
  v.length >= 3 &&
  v.length <= max &&
  v.every(
    (p) =>
      Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 0.51),
  )

/** Validates unit points read from a saved file (old one-outline format). */
export const validUnitPoints = (v: unknown): v is Ring => validRing(v, SKETCH_MAX_POINTS)

/** Validates a unit profile read from a saved file. */
export function validUnitProfile(v: unknown): v is Profile {
  return (
    Array.isArray(v) &&
    v.length >= 1 &&
    v.length <= PROFILE_MAX_PIECES &&
    v.every((piece) => Array.isArray(piece) && piece.length >= 1 && piece.every((r) => validRing(r, PROFILE_MAX_POINTS))) &&
    profilePoints(v as Profile) <= PROFILE_MAX_POINTS
  )
}
