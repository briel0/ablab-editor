import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { TransformControls } from '@react-three/drei'
import { Box3, MathUtils, Vector3 } from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Object3D } from 'three'
import { useStore } from '../store'
import { registry, sceneApi } from './sceneApi'
import { captureStart, hideReadout, showReadout } from './readout'
import type { TransformStart } from './readout'

const SELECT_COLOR = '#3da5ff'
const LOCKED_COLOR = '#ffb020'
const PAD = 0.06

// The 12 edges of a box as 24 points, written into `out`.
function boxEdges(b: Box3, out: Float32Array) {
  const { min: a, max: c } = b
  const x = [a.x - PAD, c.x + PAD], y = [a.y - PAD, c.y + PAD], z = [a.z - PAD, c.z + PAD]
  let i = 0
  const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    out[i++] = x1; out[i++] = y1; out[i++] = z1; out[i++] = x2; out[i++] = y2; out[i++] = z2
  }
  for (const yy of y) for (const zz of z) seg(x[0], yy, zz, x[1], yy, zz)
  for (const xx of x) for (const zz of z) seg(xx, y[0], zz, xx, y[1], zz)
  for (const xx of x) for (const yy of y) seg(xx, yy, z[0], xx, yy, z[1])
}

// Thick blue box around the selection, visible through other objects
// (one extra draw call), + Studio-like move/rotate/scale gizmo.
export function Selection() {
  const selectedId = useStore((s) => s.selectedId)
  const anchored = useStore((s) => (s.selectedId ? s.objects[s.selectedId]?.anchored : false))
  const tool = useStore((s) => s.tool)
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  const rotateStepDeg = useStore((s) => s.rotateStepDeg)
  const invalidate = useThree((s) => s.invalidate)
  const [target, setTarget] = useState<Object3D | null>(null)
  const start = useRef<TransformStart | null>(null)

  useEffect(() => invalidate(), [selectedId, invalidate])

  const size = useThree((s) => s.size)
  const outline = useMemo(() => {
    const mat = new LineMaterial({ color: SELECT_COLOR, linewidth: 3, depthTest: false, transparent: true })
    const line = new LineSegments2(new LineSegmentsGeometry(), mat)
    line.renderOrder = 999
    line.frustumCulled = false
    line.raycast = () => {}
    return { line, mat, box: new Box3(), last: new Box3(), pts: new Float32Array(72), tmp: new Vector3() }
  }, [])

  useEffect(() => {
    outline.mat.resolution.set(size.width, size.height)
  }, [outline, size])

  useEffect(() => {
    outline.mat.color.set(anchored ? LOCKED_COLOR : SELECT_COLOR)
    invalidate()
  }, [outline, anchored, invalidate])

  // Runs only on rendered frames (demand mode); rebuilds only if bounds changed.
  // Objects register themselves in effects whose order vs. ours is not
  // guaranteed, so resolve the selection from the registry on each frame.
  useFrame(() => {
    const t = selectedId ? (registry.get(selectedId) ?? null) : null
    if (t !== target) {
      setTarget(t)
      outline.last.makeEmpty()
    }
    outline.line.visible = !!t
    if (!t) return
    outline.box.setFromObject(t)
    if (outline.box.equals(outline.last)) return
    outline.last.copy(outline.box)
    boxEdges(outline.box, outline.pts)
    outline.line.geometry.setPositions(outline.pts)
  })

  const commit = () => {
    hideReadout()
    start.current = null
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
      <primitive object={outline.line} />
      {showGizmo && (
        <TransformControls
          ref={(c) => { sceneApi.gizmo = c as unknown as { axis: string | null } | null }}
          object={target}
          mode={tool === 'move' ? 'translate' : tool === 'rotate' ? 'rotate' : 'scale'}
          translationSnap={gridOn ? gridStep : null}
          rotationSnap={gridOn ? MathUtils.degToRad(rotateStepDeg) : null}
          scaleSnap={gridOn ? 0.5 : null}
          onChange={() => invalidate()}
          onMouseDown={() => {
            if (target) start.current = captureStart(target)
          }}
          onObjectChange={() => {
            if (target && start.current) showReadout(target, tool as 'move' | 'rotate' | 'scale', start.current)
          }}
          onMouseUp={commit}
        />
      )}
    </>
  )
}
