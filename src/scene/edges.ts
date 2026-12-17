import { EdgesGeometry, LineBasicMaterial } from 'three'
import type { BufferGeometry } from 'three'

// "Com arestas" view mode: thin black lines on the real corners of each shape.
// One EdgesGeometry per shared geometry (every copy reuses it), drawn for the
// whole world in one batch (EdgeBatch.tsx); 1px lines are the cheapest option
// on weak GPUs. Faces use
// polygonOffset (see parts.ts / models.ts) so the lines don't flicker.

/** Faces meeting at more than this angle get a line (spheres stay smooth). */
const THRESHOLD_DEG = 30

const cache = new WeakMap<BufferGeometry, EdgesGeometry>()

// Dark slate, semi-transparent: pure opaque black looked harsh and jagged on
// light parts (no antialias). Still one batch, one draw call.
export const EDGE_MATERIAL = new LineBasicMaterial({ color: 0x141821, transparent: true, opacity: 0.6 })

export const noRaycast = () => {}

export function edgesFor(g: BufferGeometry): EdgesGeometry {
  let e = cache.get(g)
  if (!e) {
    e = new EdgesGeometry(g, THRESHOLD_DEG)
    cache.set(g, e)
  }
  return e
}

/** Frees the edge lines made for a geometry that is going away. */
export function dropEdges(g: BufferGeometry) {
  const e = cache.get(g)
  if (e) {
    e.dispose()
    cache.delete(g)
  }
}
