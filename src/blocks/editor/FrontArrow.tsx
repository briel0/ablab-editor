import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, Box3Helper, BufferAttribute, BufferGeometry, LineBasicMaterial, Vector3 } from 'three'
import type { Mesh } from 'three'
import { useStore } from '../../store'
import { registry } from '../../scene/sceneApi'
import { frontOf } from '../../catalog/front'

// Programar: a flat arrow on the ground showing where the actor's front is
// (so "mova 10 passos" is not a surprise). Follows the object while running.
export default function FrontArrow() {
  const id = useStore((s) => s.selectedId)
  const object = useStore((s) => (s.selectedId ? s.objects[s.selectedId] : null))
  const invalidate = useThree((s) => s.invalidate)
  const ref = useRef<Mesh>(null)
  const radius = useRef(1)
  const geometry = useMemo(() => {
    const g = new BufferGeometry()
    // Points to +Z.
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.6, 0, 0, 0, 0, 1, 0.6, 0, 0]), 3))
    return g
  }, [])

  useEffect(() => {
    const g = id ? registry.get(id) : null
    if (g) {
      const size = new Box3().setFromObject(g).getSize(new Vector3())
      radius.current = Math.max(size.x, size.z) / 2 + 0.3
    }
    invalidate()
  }, [id, object, invalidate])

  useFrame(() => {
    const g = id ? registry.get(id) : null
    const m = ref.current
    if (!m) return
    m.visible = !!g
    if (!g) return
    const yaw = g.rotation.y + (frontOf(object) * Math.PI) / 180
    m.rotation.y = yaw
    m.position.set(g.position.x + Math.sin(yaw) * radius.current, 0.05, g.position.z + Math.cos(yaw) * radius.current)
  })

  // The object a hovered block points at.
  const hover = useStore((s) => s.hoverId)
  const outline = useMemo(() => {
    const h = new Box3Helper(new Box3(), '#ff8c1a')
    ;(h.material as LineBasicMaterial).depthTest = false
    h.raycast = () => {}
    return h
  }, [])
  useEffect(() => {
    const g = hover ? registry.get(hover) : null
    outline.visible = !!g
    if (g) outline.box.setFromObject(g).expandByScalar(0.1)
    invalidate()
  }, [hover, outline, invalidate])

  return (
    <>
      <primitive object={outline} />
      {id && (
    <mesh ref={ref} geometry={geometry} raycast={() => null} renderOrder={5}>
      <meshBasicMaterial color="#4c97ff" side={2} depthTest={false} />
    </mesh>
      )}
    </>
  )
}
