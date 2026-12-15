import { memo, useEffect, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useShallow } from 'zustand/react/shallow'
import { Vector3 } from 'three'
import type { Group, Object3D } from 'three'
import { MODEL_BY_ID } from '../catalog/catalog'
import { instantiateModel } from './models'
import { sketchGeometry } from './sketchGeometry'
import { useStore } from '../store'
import { PART_GEOMETRY, materialFor } from './parts'
import { captureStart, hideReadout, showReadout } from './readout'
import { gizmoHovered, boundsOf, ndcFromClient, raycastWorld, registry, restingPosition } from './sceneApi'

export function WorldObjects() {
  const order = useStore(useShallow((s) => s.order))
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
      {obj.kind === 'part' && obj.shape === 'sketch' && obj.points && (
        <mesh geometry={sketchGeometry(obj.points)} material={materialFor(obj.color)} />
      )}
      {obj.kind === 'part' && obj.shape && obj.shape !== 'sketch' && (
        <mesh geometry={PART_GEOMETRY[obj.shape]} material={materialFor(obj.color)} />
      )}
      {obj.kind === 'model' && obj.modelId && <ModelView modelId={obj.modelId} holder={ref} />}
    </group>
  )
})

const placeholderMat = materialFor('#c9ccd3')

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

  if (model) return <primitive object={model} />
  // Not in the catalog (anymore): a plain box keeps it visible and selectable.
  if (!info) return <mesh geometry={PART_GEOMETRY.block} material={placeholderMat} />
  return <mesh geometry={PART_GEOMETRY.block} material={placeholderMat} scale={info.size} />
}
