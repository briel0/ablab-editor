import { EdgesGeometry, LineBasicMaterial, LineSegments } from 'three'
import type { BufferGeometry, Mesh, Object3D } from 'three'

// "Com arestas" view mode: thin black lines on the real corners of each shape.
// One EdgesGeometry per shared geometry (every copy reuses it) and a single
// material; 1px lines are the cheapest option on weak GPUs. Faces use
// polygonOffset (see parts.ts / models.ts) so the lines don't flicker.

/** Faces meeting at more than this angle get a line (spheres stay smooth). */
const THRESHOLD_DEG = 30

const cache = new WeakMap<BufferGeometry, EdgesGeometry>()

export const EDGE_MATERIAL = new LineBasicMaterial({ color: 0x000000 })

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

/** Adds edge lines under every mesh of a loaded model. */
export function addEdges(root: Object3D) {
  const meshes: Mesh[] = []
  root.traverse((o) => {
    if ((o as Mesh).isMesh && !o.userData.edges) meshes.push(o as Mesh)
  })
  for (const m of meshes) {
    const line = new LineSegments(edgesFor(m.geometry), EDGE_MATERIAL)
    line.raycast = noRaycast // never steal clicks or placement hits
    m.add(line)
    m.userData.edges = line
  }
}

export function removeEdges(root: Object3D) {
  const meshes: Mesh[] = []
  root.traverse((o) => {
    if (o.userData.edges) meshes.push(o as Mesh)
  })
  for (const m of meshes) {
    m.remove(m.userData.edges)
    delete m.userData.edges
  }
}
