// A shape of the Draw tool that is complete but not yet part of the sketch:
// the child can still move it and pull its points. Plain 2D (world x/z), no
// scene, so it can be tested.

export type P2 = [number, number]

export type Draft =
  | { kind: 'lines'; pts: P2[] }
  | { kind: 'rect'; a: P2; c: P2 }
  | { kind: 'circle' | 'polygon'; center: P2; r: number }

// 32 sides: 11.25° steps, smooth even in "Com arestas" (lines from 30°).
const CIRCLE_SIDES = 32

const snap = (v: number, step: number | null) => (step ? Math.round(v / step) * step : v)

/** Radius from the center to the pointer, on the grid (0 = still too small). */
function radius(center: P2, p: P2, step: number | null) {
  return snap(Math.hypot(p[0] - center[0], p[1] - center[1]), step)
}

/** The shape between the first click (`a`) and the second (`c`). */
export function draftFrom(kind: Draft['kind'] & ('rect' | 'circle' | 'polygon'), a: P2, c: P2, step: number | null): Draft {
  return kind === 'rect' ? { kind, a, c } : { kind, center: a, r: radius(a, c, step) }
}

function ring(center: P2, r: number, n: number): P2[] {
  // A corner points away from the child (top of the screen in the top view);
  // even counts turn half a step so a side lies flat.
  const start = -Math.PI / 2 + (n % 2 === 0 ? Math.PI / n : 0)
  return Array.from({ length: n }, (_, k) => {
    const t = start + (2 * Math.PI * k) / n
    return [center[0] + r * Math.cos(t), center[1] + r * Math.sin(t)]
  })
}

const corners = (a: P2, c: P2): P2[] => [a, [c[0], a[1]], c, [a[0], c[1]]]

export function outline(d: Draft, polygonSides: number): P2[] {
  if (d.kind === 'lines') return d.pts
  if (d.kind === 'rect') return corners(d.a, d.c)
  return d.r > 0 ? ring(d.center, d.r, d.kind === 'circle' ? CIRCLE_SIDES : polygonSides) : []
}

/** The points the child can pull. Circles and polygons: the center comes first. */
export function handles(d: Draft, polygonSides: number): P2[] {
  if (d.kind === 'lines') return d.pts
  if (d.kind === 'rect') return corners(d.a, d.c)
  const [x, z] = d.center
  if (d.kind === 'polygon') return [d.center, ...ring(d.center, d.r, polygonSides)]
  return [d.center, [x, z - d.r], [x + d.r, z], [x, z + d.r], [x - d.r, z]]
}

export const isCenter = (d: Draft, handle: number) => (d.kind === 'circle' || d.kind === 'polygon') && handle === 0

/**
 * Handle `i` pulled to `p` (already on the grid). Always apply it to the shape
 * as it was when the drag started: the handle numbers follow that one.
 */
export function dragHandle(d: Draft, i: number, p: P2, step: number | null): Draft {
  if (d.kind === 'lines') return { kind: 'lines', pts: d.pts.map((q, k) => (k === i ? p : q)) }
  if (d.kind === 'rect') return { kind: 'rect', a: corners(d.a, d.c)[(i + 2) % 4], c: p } // the opposite corner stays
  if (i === 0) return { ...d, center: p }
  const r = radius(d.center, p, step)
  return r > 0 ? { ...d, r } : d
}

export function moveDraft(d: Draft, dx: number, dz: number): Draft {
  const move = ([x, z]: P2): P2 => [x + dx, z + dz]
  if (d.kind === 'lines') return { kind: 'lines', pts: d.pts.map(move) }
  if (d.kind === 'rect') return { kind: 'rect', a: move(d.a), c: move(d.c) }
  return { ...d, center: move(d.center) }
}

export function inside([x, z]: P2, poly: P2[]): boolean {
  let odd = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd
  }
  return odd
}
