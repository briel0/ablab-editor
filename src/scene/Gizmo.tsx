import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { MathUtils } from 'three'
import type { Object3D } from 'three'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { useStore } from '../store'
import type { Tool } from '../store'
import { sceneApi } from './sceneApi'
import { captureStart, hideReadout, showReadout } from './readout'
import type { TransformStart } from './readout'
import { simplifyGizmo, thickenGizmo } from './thickGizmo'

// three's own TransformControls (mesh-based handles we can thicken), not
// drei's, which wraps an older line-based version drawn 1px wide.
const MODE = { move: 'translate', rotate: 'rotate', scale: 'scale' } as const

export function Gizmo({ target, id, tool }: { target: Object3D; id: string; tool: Exclude<Tool, 'select'> }) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  const rotateStepDeg = useStore((s) => s.rotateStepDeg)

  // Latest values for the event listeners below.
  const live = useRef({ target, id, tool })
  live.current = { target, id, tool }

  const ref = useRef<TransformControls | null>(null)

  // Created inside the effect so StrictMode's mount/unmount/mount in dev
  // can't leave us with a disposed, disconnected instance.
  useEffect(() => {
    const controls = new TransformControls(camera, gl.domElement)
    ref.current = controls
    const helper = controls.getHelper()
    thickenGizmo(helper)
    simplifyGizmo(helper)
    scene.add(helper)
    sceneApi.gizmo = controls
    let start: TransformStart | null = null

    const onChange = () => invalidate()
    const onDown = () => {
      start = captureStart(live.current.target)
    }
    const onObjectChange = () => {
      if (start) showReadout(live.current.target, live.current.tool, start, controls.axis)
    }
    const onUp = () => {
      hideReadout()
      start = null
      const { target: t, id: objId } = live.current
      const { position: p, rotation: r, scale: s } = t
      useStore.getState().update(objId, {
        position: [p.x, p.y, p.z],
        rotation: [r.x, r.y, r.z],
        scale: [Math.max(s.x, 0.05), Math.max(s.y, 0.05), Math.max(s.z, 0.05)],
      })
    }
    controls.addEventListener('change', onChange)
    controls.addEventListener('mouseDown', onDown)
    controls.addEventListener('objectChange', onObjectChange)
    controls.addEventListener('mouseUp', onUp)
    return () => {
      controls.removeEventListener('change', onChange)
      controls.removeEventListener('mouseDown', onDown)
      controls.removeEventListener('objectChange', onObjectChange)
      controls.removeEventListener('mouseUp', onUp)
      controls.detach()
      scene.remove(helper)
      controls.dispose()
      if (sceneApi.gizmo === controls) sceneApi.gizmo = null
      ref.current = null
      invalidate()
    }
  }, [camera, gl, scene, invalidate])

  useEffect(() => {
    ref.current?.attach(target)
    invalidate()
  }, [camera, gl, scene, target, invalidate])

  useEffect(() => {
    const controls = ref.current
    if (!controls) return
    controls.setMode(MODE[tool])
    controls.setTranslationSnap(gridOn ? gridStep : null)
    controls.setRotationSnap(gridOn ? MathUtils.degToRad(rotateStepDeg) : null)
    controls.setScaleSnap(gridOn ? 0.5 : null)
    invalidate()
  }, [camera, gl, scene, tool, gridOn, gridStep, rotateStepDeg, invalidate])

  return null
}
