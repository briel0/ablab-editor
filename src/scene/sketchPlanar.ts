import { difference, union } from 'polygon-clipping'
import type { P2, Profile, Ring } from './sketchGeometry'

// The 2D side of the Draw tool, with no scene, so it can be tested: joining and
// cutting shapes, and finding what the open lines close. Lines connect wherever
// they meet (ends, middles, crossings), with each other and with the sides of
// the shapes already there.

export type Segment = [P2, P2]

/** Smaller than this (world units²) is a sliver, not a shape. */
const MIN_AREA = 0.05
const EPS = 1e-3

const key = ([x, z]: P2) => `${Math.round(x / EPS)},${Math.round(z / EPS)}`
const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
const signedArea = (r: Ring) => r.reduce((s, p, i) => s + cross([0, 0], p, r[(i + 1) % r.length]), 0) / 2

export const profileArea = (p: Profile) =>
  p.reduce((sum, [outer, ...holes]) => sum + Math.abs(signedArea(outer)) - holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0), 0)

export const profileEdges = (p: Profile): Segment[] =>
  p.flat().flatMap((ring) => ring.map((a, i): Segment => [a, ring[(i + 1) % ring.length]]))

// polygon-clipping repeats the first point of each ring, and gives up ("Unable
// to complete output ring") on almost-equal coordinates: everything goes in and
// out rounded, and without points in the middle of a straight side.
function clean(ring: Ring, step: number): Ring {
  const r = ring.map(([x, z]): P2 => [Math.round(x / step) * step, Math.round(z / step) * step])
  return r.filter((p, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]
    return Math.abs(cross(a, p, b)) > 1e-6
  })
}

/** The sketch with `rings` joined to it or cut out; null if it can't be done. */
export function combine(sketch: Profile, rings: Ring[], cut: boolean): Profile | null {
  // Rarely the fine grid still trips the library; a coarser one gets through.
  for (const step of [1e-4, 1e-3, 1e-2]) {
    try {
      const tidy = (p: Profile) =>
        p.map((piece) => piece.map((r) => clean(r, step)).filter((r) => r.length >= 3)).filter((piece) => piece.length)
      let next = tidy(sketch)
      for (const ring of rings) {
        const shape = tidy([[ring]])
        if (!shape.length) continue
        if (cut && !next.length) break
        const out = cut ? difference(next, shape) : next.length ? union(next, shape) : union(shape)
        next = tidy(out.map((piece) => piece.map((r) => r.slice(0, -1) as Ring)))
      }
      return next
    } catch {
      continue
    }
  }
  return null
}

type Edge = { a: string; b: string; stroke: boolean }

/** All segments cut where they touch or cross, without repeats. */
function planarize(segments: Segment[], stroke: boolean[]) {
  const points = new Map<string, P2>()
  const vertex = (p: P2) => {
    const k = key(p)
    if (!points.has(k)) points.set(k, p)
    return k
  }
  const cuts = segments.map(([a, b]) => [
    { t: 0, k: vertex(a) },
    { t: 1, k: vertex(b) },
  ])
  /** Where `p` sits along segment `i`, if it is on it (and not at an end). */
  const along = (i: number, p: P2) => {
    const [a, b] = segments[i]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < EPS || Math.abs(cross(a, b, p)) / len > EPS) return
    const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len)
    if (t > EPS / len && t < 1 - EPS / len) cuts[i].push({ t, k: vertex(p) })
  }
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const [a, b] = segments[i], [c, d] = segments[j]
      along(i, c)
      along(i, d)
      along(j, a)
      along(j, b)
      const o1 = cross(a, b, c), o2 = cross(a, b, d), o3 = cross(c, d, a), o4 = cross(c, d, b)
      if (o1 * o2 < 0 && o3 * o4 < 0) {
        const t = o3 / (o3 - o4), u = o1 / (o1 - o2)
        const k = vertex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
        cuts[i].push({ t, k })
        cuts[j].push({ t: u, k })
      }
    }
  }
  const edges = new Map<string, Edge>()
  cuts.forEach((list, i) => {
    list.sort((p, q) => p.t - q.t)
    for (let n = 1; n < list.length; n++) {
      const a = list[n - 1].k, b = list[n].k
      if (a === b) continue
      const id = a < b ? `${a}|${b}` : `${b}|${a}`
      const e = edges.get(id)
      if (e) e.stroke ||= stroke[i]
      else edges.set(id, { a, b, stroke: stroke[i] })
    }
  })
  return { points, edges: [...edges.values()] }
}

/** The smallest areas the segments close, each with its edges. */
function faces(segments: Segment[], stroke: boolean[]) {
  const { points, edges } = planarize(segments, stroke)
  const next = new Map<string, Set<string>>()
  for (const { a, b } of edges) {
    if (!next.has(a)) next.set(a, new Set())
    if (!next.has(b)) next.set(b, new Set())
    next.get(a)!.add(b)
    next.get(b)!.add(a)
  }
  // Edges that are in no loop (tails, bridges between loops) would be walked
  // both ways and spoil the outlines: drop them first.
  const inLoop = (a: string, b: string) => {
    const seen = new Set([a])
    const queue = [a]
    while (queue.length) {
      const from = queue.pop()!
      for (const to of next.get(from)!) {
        if (seen.has(to) || (from === a && to === b)) continue
        if (to === b) return true
        seen.add(to)
        queue.push(to)
      }
    }
    return false
  }
  for (const { a, b } of edges.filter((e) => !inLoop(e.a, e.b))) {
    next.get(a)!.delete(b)
    next.get(b)!.delete(a)
  }
  const angle = (from: string, to: string) => {
    const p = points.get(from)!, q = points.get(to)!
    return Math.atan2(q[1] - p[1], q[0] - p[0])
  }
  const around = new Map([...next].map(([k, set]) => [k, [...set].sort((a, b) => angle(k, a) - angle(k, b))]))
  const isStroke = new Set(edges.filter((e) => e.stroke).flatMap((e) => [`${e.a}|${e.b}`, `${e.b}|${e.a}`]))

  const walked = new Set<string>()
  const found: { ring: Ring; area: number; stroke: boolean; edges: string[] }[] = []
  const add = (loop: string[]) => {
    const ring = loop.map((k) => points.get(k)!)
    const area = signedArea(ring)
    if (area < MIN_AREA) return // the outside of a figure turns the other way
    const own = loop.map((k, i) => `${k}|${loop[(i + 1) % loop.length]}`)
    found.push({ ring, area, stroke: own.some((e) => isStroke.has(e)), edges: own })
  }
  for (const [start, list] of around) {
    for (const first of list) {
      if (walked.has(`${start}|${first}`)) continue
      const path: string[] = []
      let a = start, b = first
      while (!walked.has(`${a}|${b}`)) {
        walked.add(`${a}|${b}`)
        // A point met twice closes a loop of its own.
        const at = path.indexOf(a)
        if (at >= 0) add(path.splice(at))
        path.push(a)
        const out = around.get(b)!
        ;[a, b] = [b, out[(out.indexOf(a) + out.length - 1) % out.length]]
      }
      add(path)
    }
  }
  return { found, points, edges }
}

/**
 * The child left a line (`stroke`): joins (or cuts) what it closes. `lines` are
 * the open segments left afterwards. `changed`: the shapes are different now.
 * Null if the shapes can't be computed.
 */
export function addStroke(sketch: Profile, lines: Segment[], stroke: Segment[], cut: boolean) {
  const open = [...lines, ...stroke]
  const fresh = [...lines.map(() => false), ...stroke.map(() => true)]
  const sides = profileEdges(sketch)
  const all = () => faces([...sides, ...open], [...sides.map(() => false), ...fresh])
  let chosen
  if (cut) {
    // A hole drawn whole wins; if it leans on the shape, cut the smallest area.
    chosen = faces(open, fresh).found.filter((f) => f.stroke)
    if (!chosen.length) chosen = all().found.filter((f) => f.stroke).sort((a, b) => a.area - b.area).slice(0, 1)
  } else chosen = all().found.filter((f) => f.stroke)

  const unchanged = { shapes: sketch, lines: open, changed: false, closed: chosen.length > 0 }
  if (!chosen.length) return unchanged
  const shapes = combine(sketch, chosen.map((f) => f.ring), cut)
  if (!shapes) return null
  if (Math.abs(profileArea(shapes) - profileArea(sketch)) < EPS) return unchanged

  // Lines that are now a side of a shape are done; the rest stay.
  const used = new Set(chosen.flatMap((f) => f.edges.flatMap((e) => [e, e.split('|').reverse().join('|')])))
  const rest = planarize(open, fresh)
  const left = rest.edges
    .map((e): Segment => [rest.points.get(e.a)!, rest.points.get(e.b)!])
    .filter(([a, b]) => !used.has(`${key(a)}|${key(b)}`) && !onEdge(a, b, chosen.map((f) => f.ring)))
  return { shapes, lines: left, changed: true, closed: true }
}

/** Is the segment a-b part of one of these outlines? */
function onEdge(a: P2, b: P2, rings: Ring[]) {
  const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return rings.some((r) =>
    r.some((p, i) => {
      const q = r[(i + 1) % r.length]
      const len = Math.hypot(q[0] - p[0], q[1] - p[1])
      const t = ((mid[0] - p[0]) * (q[0] - p[0]) + (mid[1] - p[1]) * (q[1] - p[1])) / (len * len)
      return Math.abs(cross(p, q, mid)) / len < EPS && t >= 0 && t <= 1
    }),
  )
}
