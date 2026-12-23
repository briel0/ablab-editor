import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, Vector3 } from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Object3D } from 'three'
import { useStore } from '../store'
import { registry } from './sceneApi'
import { Handles } from './Handles'
import { Rig } from './rig'
import { membersOf } from '../groups'

const SELECT_COLOR = '#3da5ff'
const LOCKED_COLOR = '#ffb020'
const PAD = 0.06

// The 12 edges of a box as 24 points, written into `out`.
export function boxEdges(b: Box3, out: Float32Array) {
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
  const running = useStore((s) => s.running)
  const aligning = useStore((s) => s.align !== null)
  const invalidate = useThree((s) => s.invalidate)
  const [target, setTarget] = useState<Object3D | null>(null)
  // The pieces outlined: the whole set, unless working on one piece.
  const ids = useStore(
    useShallow((s) => (!s.selectedId ? [] : s.piece ? [s.selectedId] : membersOf(s.objects, s.order, s.selectedId))),
  )
  const rig = useMemo(() => (ids.length > 1 ? new Rig(ids) : undefined), [ids])
  const gluing = useStore((s) => s.gluing)

  useEffect(() => invalidate(), [ids, invalidate])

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
    outline.box.makeEmpty()
    for (const id of ids) {
      const g = registry.get(id)
      if (g) outline.box.expandByObject(g)
    }
    if (outline.box.equals(outline.last)) return
    outline.last.copy(outline.box)
    boxEdges(outline.box, outline.pts)
    outline.line.geometry.setPositions(outline.pts)
  })

  const showGizmo = target && selectedId && !running && !anchored && !aligning && !gluing && (tool === 'move' || tool === 'rotate' || tool === 'scale')

  return (
    <>
      <primitive object={outline.line} />
      {showGizmo && <Handles target={rig?.proxy ?? target} id={selectedId} tool={tool} rig={rig} />}
    </>
  )
}
