import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, LineSegments } from 'three'
import type { Material, Mesh, Object3D } from 'three'
import { useStore } from '../store'
import { EDGE_MATERIAL, edgesFor, noRaycast } from './edges'
import { registry } from './sceneApi'

// "Com arestas": the edge lines of every object in the world drawn as ONE
// LineSegments (1 draw call) instead of one per mesh, which doubled the draw
// calls (384 -> 766 in the stress world, budget 400). Same look.
//
// Each frame that renders (frameloop "demand", so only when something moved),
// it walks the objects' meshes:
// - if the list of meshes or their geometries changed (object added/removed,
//   model loaded, rounded shape stretched): rebuild the whole buffer;
// - else, a mesh whose world matrix changed (dragging, handles, typing a
//   number) gets only its own slice rewritten and uploaded.
// The lines are in world space, so nothing lags behind while dragging.

type Slot = { mesh: Mesh; geometry: BufferGeometry; src: Float32Array; offset: number; matrix: Float64Array; hidden: boolean }

/** "esconda" hides the object's group, not the mesh itself. */
function isHidden(o: Object3D | null) {
  for (; o; o = o.parent) if (!o.visible) return true
  return false
}

const meshes: Mesh[] = []
function collectMeshes() {
  meshes.length = 0
  for (const root of registry.values()) {
    root.updateMatrixWorld()
    root.traverse((o) => {
      const m = o as Mesh
      // Skip the invisible stand-in box of a model that is still loading.
      if (m.isMesh && m.visible && (m.material as Material).visible !== false) meshes.push(m)
    })
  }
  return meshes
}

function sameMatrix(a: Float64Array, b: ArrayLike<number>) {
  for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false
  return true
}

function writeSlot(s: Slot, out: Float32Array) {
  const e = s.mesh.matrixWorld.elements
  const src = s.src
  s.matrix.set(e)
  // Hidden: zero-length lines, so the buffer keeps its size (no rebuild).
  if (s.hidden) return void out.fill(0, s.offset * 3, s.offset * 3 + src.length)
  for (let i = 0, o = s.offset * 3; i < src.length; i += 3, o += 3) {
    const x = src[i], y = src[i + 1], z = src[i + 2]
    out[o] = e[0] * x + e[4] * y + e[8] * z + e[12]
    out[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
    out[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
  }
}

// One canvas, one batch: kept at module level (it is mutable render state, not
// React state).
const line = new LineSegments(new BufferGeometry(), EDGE_MATERIAL)
line.raycast = noRaycast
line.frustumCulled = false // slices move without updating the bounds
line.matrixAutoUpdate = false // already in world space
const state = { line, slots: [] as Slot[] }

export function EdgeBatch() {
  const on = useStore((s) => s.viewMode === 'edges')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)


  useEffect(() => {
    if (!on) return
    scene.add(state.line)
    invalidate()
    return () => {
      scene.remove(state.line)
      state.line.geometry.dispose()
      state.line.geometry = new BufferGeometry()
      state.slots = []
      invalidate()
    }
  }, [on, scene, invalidate])

  useFrame(() => {
    if (!on) return
    const list = collectMeshes()
    const { slots, line } = state
    const changed = list.length !== slots.length || list.some((m, i) => slots[i].mesh !== m || slots[i].geometry !== m.geometry)

    if (changed) {
      let total = 0
      state.slots = list.map((mesh) => {
        const src = edgesFor(mesh.geometry).attributes.position.array as Float32Array
        const slot = { mesh, geometry: mesh.geometry, src, offset: total, matrix: new Float64Array(16), hidden: isHidden(mesh) }
        total += src.length / 3
        return slot
      })
      const out = new Float32Array(total * 3)
      for (const s of state.slots) writeSlot(s, out)
      line.geometry.dispose()
      line.geometry = new BufferGeometry()
      line.geometry.setAttribute('position', new BufferAttribute(out, 3))
      return
    }

    const attr = line.geometry.getAttribute('position') as BufferAttribute | undefined
    if (!attr) return
    const out = attr.array as Float32Array
    let dirty = false
    for (const s of slots) {
      const hidden = isHidden(s.mesh)
      if (hidden === s.hidden && sameMatrix(s.matrix, s.mesh.matrixWorld.elements)) continue
      s.hidden = hidden
      writeSlot(s, out)
      attr.addUpdateRange(s.offset * 3, s.src.length)
      dirty = true
    }
    if (dirty) attr.needsUpdate = true
  })

  return null
}
