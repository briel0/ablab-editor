import { useEffect, useMemo, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { TransformControls } from '@react-three/drei'
import { Box3, Box3Helper, Color, MathUtils } from 'three'
import type { Object3D } from 'three'
import { useStore } from '../store'
import { registry, sceneApi } from './sceneApi'

// Blue box around the selection + Studio-like move/rotate/scale gizmo.
export function Selection() {
  const selectedId = useStore((s) => s.selectedId)
  const anchored = useStore((s) => (s.selectedId ? s.objects[s.selectedId]?.anchored : false))
  const tool = useStore((s) => s.tool)
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  const rotateStepDeg = useStore((s) => s.rotateStepDeg)
  const invalidate = useThree((s) => s.invalidate)
  const [target, setTarget] = useState<Object3D | null>(null)

  // The object registers itself in an effect, so look it up after render.
  useEffect(() => {
    setTarget(selectedId ? (registry.get(selectedId) ?? null) : null)
    invalidate()
  }, [selectedId, invalidate])

  const helper = useMemo(() => {
    const h = new Box3Helper(new Box3(), new Color('#3da5ff'))
    h.raycast = () => {}
    return h
  }, [])

  useFrame(() => {
    helper.visible = !!target
    if (target) helper.box.setFromObject(target)
  })

  const commit = () => {
    if (!target || !selectedId) return
    const { position: p, rotation: r, scale: s } = target
    useStore.getState().update(selectedId, {
      position: [p.x, p.y, p.z],
      rotation: [r.x, r.y, r.z],
      scale: [Math.max(s.x, 0.05), Math.max(s.y, 0.05), Math.max(s.z, 0.05)],
    })
  }

  const showGizmo = target && !anchored && tool !== 'select'

  return (
    <>
      <primitive object={helper} />
      {showGizmo && (
        <TransformControls
          ref={(c) => { sceneApi.gizmo = c as unknown as { axis: string | null } | null }}
          object={target}
          mode={tool === 'move' ? 'translate' : tool === 'rotate' ? 'rotate' : 'scale'}
          translationSnap={gridOn ? gridStep : null}
          rotationSnap={gridOn ? MathUtils.degToRad(rotateStepDeg) : null}
          scaleSnap={gridOn ? 0.5 : null}
          onChange={() => invalidate()}
          onMouseUp={commit}
        />
      )}
    </>
  )
}
