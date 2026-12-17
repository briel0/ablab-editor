import { memo, useEffect, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useShallow } from 'zustand/react/shallow'
import { LineBasicMaterial, MeshBasicMaterial, Vector3 } from 'three'
import type { Group, Object3D } from 'three'
import { MODEL_BY_ID } from '../catalog/catalog'
import { instantiateModel } from './models'
import { profileOf, sketchGeometry, sketchKey, sweepSketchGeometries } from './sketchGeometry'
import { useStore } from '../store'
import { PART_GEOMETRY, materialFor } from './parts'
import { addEdges, EDGE_MATERIAL, edgesFor, noRaycast, removeEdges } from './edges'
import type { BufferGeometry, Material } from 'three'
import { captureStart, hideReadout, showReadout } from './readout'
import { gizmoHovered, boundsOf, ndcFromClient, raycastWorld, registry, restingPosition } from './sceneApi'

// After the world changes (and settles for a moment), free drawn-shape
// geometries that no object uses any more.
const SWEEP_DELAY_MS = 2000
function sweepUnused() {
  const { objects, order } = useStore.getState()
  const inUse = new Set<string>()
  for (const id of order) {
    const o = objects[id]
    const profile = o.shape === 'sketch' ? profileOf(o) : null
    if (profile) inUse.add(sketchKey(profile, o.round ?? 0, o.scale[0] / o.scale[2]))
  }
  sweepSketchGeometries(inUse)
}

export function WorldObjects() {
  const order = useStore(useShallow((s) => s.order))
  useEffect(() => {
    let timer = 0
    const unsub = useStore.subscribe((s, prev) => {
      if (s.objects === prev.objects) return
      clearTimeout(timer)
      timer = window.setTimeout(sweepUnused, SWEEP_DELAY_MS)
    })
    return () => {
      unsub()
      clearTimeout(timer)
    }
  }, [])
  return (
    <>
      {order.map((id) => (
        <ObjectView key={id} id={id} />
      ))}
    </>
  )
}

const half = new Vector3()

// Each object subscribes only to its own record (performance rule 6).
const ObjectView = memo(function ObjectView({ id }: { id: string }) {
  const obj = useStore((s) => s.objects[id])
  const ref = useRef<Group>(null)
  const invalidate = useThree((s) => s.invalidate)
  const gl = useThree((s) => s.gl)

  useEffect(() => {
    const g = ref.current
    if (!g) return
    registry.set(id, g)
    invalidate()
    return () => {
      registry.delete(id)
      invalidate()
    }
  }, [id, invalidate])

  if (!obj) return null

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || gizmoHovered()) return
    e.stopPropagation()
    const s = useStore.getState()
    s.select(id)
    if (s.tool !== 'select' || obj.anchored || !ref.current) return

    // Surface drag: move the Object3D directly, commit to the store on release.
    const g = ref.current
    const b = boundsOf(g)
    const pivotToBottom = g.position.y - b.min.y
    b.getSize(half).multiplyScalar(0.5)
    const halfSize = half.clone()
    let moved = false
    const start = captureStart(g)
    const el = gl.domElement

    const onMove = (ev: PointerEvent) => {
      const p = ndcFromClient(ev.clientX, ev.clientY)
      const hit = p && raycastWorld(p, id)
      if (!hit) return
      const st = useStore.getState()
      const pos = restingPosition(hit, pivotToBottom, halfSize, st.gridOn ? st.gridStep : null)
      g.position.set(pos[0], pos[1], pos[2])
      moved = true
      showReadout(g, 'drag', start)
      invalidate()
    }
    const onUp = () => {
      el.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      hideReadout()
      if (moved) useStore.getState().update(id, { position: [g.position.x, g.position.y, g.position.z] })
    }
    el.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <group
      ref={ref}
      position={obj.position}
      rotation={[obj.rotation[0], obj.rotation[1], obj.rotation[2], 'YXZ']}
      scale={obj.scale}
      onPointerDown={onPointerDown}
    >
      {obj.kind === 'part' && obj.shape === 'sketch' && profileOf(obj) && (
        <PartMesh
          geometry={sketchGeometry(profileOf(obj)!, obj.round ?? 0, obj.scale[0] / obj.scale[2])}
          material={materialFor(obj.color)}
        />
      )}
      {obj.kind === 'part' && obj.shape && obj.shape !== 'sketch' && (
        <PartMesh geometry={PART_GEOMETRY[obj.shape]} material={materialFor(obj.color)} />
      )}
      {obj.kind === 'model' && obj.modelId && <ModelView modelId={obj.modelId} holder={ref} />}
    </group>
  )
})

const placeholderMat = materialFor('#c9ccd3')
// While a model loads: an invisible box (still clickable, still gives handles
// and bounds) with a light outline, so it doesn't read as a big gray block.
const loadingMat = new MeshBasicMaterial({ visible: false })
const LOADING_LINE = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })

// A part's mesh, plus its black edge lines in the "Com arestas" view.
// dispose={null}: geometries are shared caches, never freed per object.
function PartMesh({ geometry, material }: { geometry: BufferGeometry; material: Material }) {
  const edges = useStore((s) => s.viewMode === 'edges')
  return (
    <mesh geometry={geometry} material={material}>
      {edges && (
        <lineSegments geometry={edgesFor(geometry)} material={EDGE_MATERIAL} raycast={noRaycast} dispose={null} />
      )}
    </mesh>
  )
}

// Loads the catalog model on demand; shows a light box of the right size
// meanwhile so placement, selection and handles work right away.
function ModelView({ modelId, holder }: { modelId: string; holder: React.RefObject<Group | null> }) {
  const [model, setModel] = useState<Object3D | null>(null)
  const invalidate = useThree((s) => s.invalidate)
  const info = MODEL_BY_ID.get(modelId)

  useEffect(() => {
    if (holder.current && info) holder.current.userData.baseSize = new Vector3(...info.size)
  }, [holder, info])

  useEffect(() => {
    let alive = true
    instantiateModel(modelId)
      .then((m) => alive && setModel(m))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [modelId])

  useEffect(() => invalidate(), [model, invalidate])

  const edges = useStore((s) => s.viewMode === 'edges')
  useEffect(() => {
    if (!model || !edges) return
    addEdges(model)
    invalidate()
    return () => {
      removeEdges(model)
      invalidate()
    }
  }, [model, edges, invalidate])

  if (model) return <primitive object={model} />
  // Not in the catalog (anymore): a plain box keeps it visible and selectable.
  if (!info) return <PartMesh geometry={PART_GEOMETRY.block} material={placeholderMat} />
  return (
    <group scale={info.size}>
      <mesh geometry={PART_GEOMETRY.block} material={loadingMat}>
        <lineSegments geometry={edgesFor(PART_GEOMETRY.block)} material={LOADING_LINE} raycast={noRaycast} dispose={null} />
      </mesh>
    </group>
  )
}
