import { BufferAttribute, Mesh, MeshLambertMaterial } from 'three'
import type { BufferGeometry, Object3D } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// The three.js renderer makes one draw call per material: a fridge or a wall
// with 3 to 5 flat colors cost 3 to 5 each. Here the colors move to the
// vertices and the pieces become one mesh (1 draw call). Only in memory: the
// GLB files keep their pieces, and `geometry.userData.parts` says which
// vertices are which, so painting part by part stays possible (clone the
// geometry and rewrite the `color` attribute of one range).
// Glass becomes opaque on purpose: transparency would need a second draw call.

export interface ModelPart {
  /** Material name in the GLB. */
  name: string
  color: string
  /** 1 = solid; the glass keeps its value here even though it is drawn solid. */
  opacity: number
  /** Range in the vertex attributes. */
  start: number
  count: number
}

// One material for every merged model.
const merged = new MeshLambertMaterial({
  vertexColors: true,
  polygonOffset: true, // edge lines stay crisp ("Com arestas" view)
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
})
merged.name = 'merged'

/** Flat color, front faces only, no mirrored transform. */
function canMerge(m: Mesh): boolean {
  const mat = m.material
  if (Array.isArray(mat)) return false
  const l = mat as MeshLambertMaterial
  return !!l.isMeshLambertMaterial && !l.map && !l.vertexColors && l.side === 0 && m.matrixWorld.determinant() > 0
}

/** Replaces the flat-color meshes under `root` (at the origin) by one mesh. */
export function mergeParts(root: Object3D) {
  root.updateMatrixWorld(true)
  const meshes: Mesh[] = []
  root.traverse((o) => {
    const m = o as Mesh
    if (m.isMesh && canMerge(m)) meshes.push(m)
  })
  if (meshes.length < 2) return

  const parts: ModelPart[] = []
  let start = 0
  const geometries: BufferGeometry[] = meshes.map((m) => {
    const g = m.geometry.clone()
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    g.applyMatrix4(m.matrixWorld)
    const mat = m.material as MeshLambertMaterial
    const count = g.attributes.position.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) mat.color.toArray(colors, i * 3)
    g.setAttribute('color', new BufferAttribute(colors, 3))
    parts.push({ name: mat.name, color: `#${mat.color.getHexString()}`, opacity: mat.opacity, start, count })
    start += count
    return g
  })

  const geometry = mergeGeometries(geometries)
  if (!geometry) return // different vertex layouts: leave the model as it is
  geometry.userData.parts = parts
  // The edge lines are still made piece by piece (see edges.ts): on the merged
  // shape the lines between two colors of a flat face would disappear.
  geometry.userData.edgeSources = geometries
  for (const m of meshes) m.removeFromParent()
  root.add(new Mesh(geometry, merged))
}
