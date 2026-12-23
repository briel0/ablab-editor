import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  Box3,
  CylinderGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { Object3D } from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { useStore } from '../store'
import type { Tool } from '../store'
import { registry, sceneApi } from './sceneApi'
import { commitPose } from './rig'
import type { Rig } from './rig'
import { captureStart, hideReadout, showReadout } from './readout'
import type { TransformStart } from './readout'
import { t as tr } from '../i18n'

// Roblox Studio-style handles, outside the object:
//  move   -> 6 arrows, one out of each face of the world bounding box
//  scale  -> 6 balls on the faces of the local box; dragging one face resizes
//            that side only (the opposite face stays put)
//  rotate -> 3 rings around the object, sized to it
// Arrows and balls keep a constant on-screen size. Picking is done in screen
// space (cheap, and never fights with object selection).

type Kind = Exclude<Tool, 'select'>
type AxisName = 'x' | 'y' | 'z'
const AXES: AxisName[] = ['x', 'y', 'z']
const UNIT: Record<AxisName, Vector3> = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) }
const COLOR: Record<AxisName, string> = { x: '#ff3b30', y: '#34c759', z: '#2f7fff' }
const HOVER = '#ffd60a'

const ARROW_PX = 80 // arrow length on screen
const GAP_PX = 6 // gap between the face and the handle
const BALL_PX = 12 // ball radius on screen
const PICK_PX = 12 // how close the mouse must be to grab
const MIN_SIZE = 0.2

// Unit arrow along +Y, 1 unit long.
const shaftGeo = new CylinderGeometry(0.035, 0.035, 0.7, 8).translate(0, 0.35, 0)
const coneGeo = new CylinderGeometry(0, 0.1, 0.3, 14).translate(0, 0.85, 0)
const ballGeo = new SphereGeometry(1, 16, 12)

function handleMaterial(color: string) {
  return new MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, toneMapped: false })
}

interface Handle {
  axis: AxisName
  sign: 1 | -1
  group: Group
  mats: (MeshBasicMaterial | LineMaterial)[]
  // screen-space picking data, refreshed each frame
  a: Vector2
  b: Vector2
}

const tmp = new Vector3()
const tmp2 = new Vector3()
const box = new Box3()
const raycaster = new Raycaster()
const ndc = new Vector2()
const qTmp = new Quaternion()

function toScreen(p: Vector3, cam: PerspectiveCamera, w: number, h: number, out: Vector2) {
  tmp2.copy(p).project(cam)
  return out.set(((tmp2.x + 1) / 2) * w, ((1 - tmp2.y) / 2) * h)
}

function distToSegment(p: Vector2, a: Vector2, b: Vector2) {
  const abx = b.x - a.x, aby = b.y - a.y
  const len2 = abx * abx + aby * aby
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby))
}

// Parameter along the line (p0, d) closest to the mouse ray.
function closestT(p0: Vector3, d: Vector3, ray: Raycaster['ray']): number | null {
  const w0 = tmp.copy(p0).sub(ray.origin)
  const b = d.dot(ray.direction)
  const denom = 1 - b * b
  if (denom < 1e-4) return null
  return (b * ray.direction.dot(w0) - d.dot(w0)) / denom
}

const snap = (v: number, step: number | null) => (step ? Math.round(v / step) * step : v)

export function Handles({ target, id, tool, rig }: { target: Object3D; id: string; tool: Kind; rig?: Rig }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)

  const live = useRef({ target, id, tool, rig })
  live.current = { target, id, tool, rig }
  const dragging = useRef(false)

  // Build the handle set for the current tool.
  const handles = useMemo(() => {
    const list: Handle[] = []
    for (const axis of AXES) {
      if (tool === 'rotate') {
        const mat = new LineMaterial({ color: COLOR[axis], linewidth: 5, depthTest: false, transparent: true })
        const geo = new LineGeometry()
        const pts: number[] = []
        for (let i = 0; i <= 64; i++) {
          const t = (i / 64) * Math.PI * 2
          pts.push(Math.cos(t), Math.sin(t), 0)
        }
        geo.setPositions(pts)
        const line = new Line2(geo, mat)
        line.renderOrder = 1000
        line.frustumCulled = false
        const group = new Group()
        group.add(line)
        // circle is in XY (normal Z): turn it so its normal is the axis
        if (axis === 'x') line.rotation.y = Math.PI / 2
        if (axis === 'y') line.rotation.x = Math.PI / 2
        list.push({ axis, sign: 1, group, mats: [mat], a: new Vector2(), b: new Vector2() })
        continue
      }
      for (const sign of [1, -1] as const) {
        const mat = handleMaterial(COLOR[axis])
        const group = new Group()
        if (tool === 'move') {
          const shaft = new Mesh(shaftGeo, mat)
          const cone = new Mesh(coneGeo, mat)
          shaft.renderOrder = cone.renderOrder = 1000
          group.add(shaft, cone)
        } else {
          const ball = new Mesh(ballGeo, mat)
          ball.renderOrder = 1000
          group.add(ball)
        }
        list.push({ axis, sign, group, mats: [mat], a: new Vector2(), b: new Vector2() })
      }
    }
    return list
  }, [tool])

  const root = useMemo(() => new Group(), [])
  useEffect(() => {
    for (const h of handles) root.add(h.group)
    invalidate()
    return () => {
      for (const h of handles) {
        root.remove(h.group)
        h.mats.forEach((m) => m.dispose())
        h.group.traverse((o) => {
          if (o instanceof Line2) o.geometry.dispose()
        })
      }
    }
  }, [handles, root, invalidate])

  useEffect(() => {
    for (const h of handles) for (const m of h.mats) if (m instanceof LineMaterial) m.resolution.set(size.width, size.height)
    invalidate()
  }, [handles, size, invalidate])

  // Geometry of the current frame, shared with the pointer handlers.
  const frame = useRef({ center: new Vector3(), ringR: 1, hovered: null as Handle | null })

  useFrame(() => {
    const t = live.current.target
    // A set's stand-in follows its pieces, except while it is what moves them.
    if (!dragging.current) live.current.rig?.sync()
    const w = size.width, h = size.height
    box.setFromObject(t)
    const center = box.getCenter(frame.current.center)
    const half = box.getSize(tmp).multiplyScalar(0.5).clone()
    const dist = camera.position.distanceTo(center)
    const worldPerPx = (2 * dist * Math.tan(MathUtils.degToRad(camera.fov / 2))) / h

    if (tool === 'rotate') {
      const r = Math.max(half.length() * 1.1, worldPerPx * 60)
      frame.current.ringR = r
      for (const hd of handles) {
        hd.group.position.copy(center)
        hd.group.scale.setScalar(r)
      }
      return
    }

    // local half size along the object's own axes (scale) or world AABB (move)
    const base = (t.userData.baseSize as Vector3 | undefined) ?? new Vector3(1, 1, 1)
    const localHalf = base.clone().multiply(t.scale).multiplyScalar(0.5)
    for (const hd of handles) {
      const dir =
        tool === 'scale'
          ? tmp2.copy(UNIT[hd.axis]).applyQuaternion(t.getWorldQuaternion(qTmp)).multiplyScalar(hd.sign)
          : tmp2.copy(UNIT[hd.axis]).multiplyScalar(hd.sign)
      const reach = tool === 'scale' ? localHalf[hd.axis] : half[hd.axis]
      const d = dir.clone()
      const facePos = center.clone().addScaledVector(d, reach + GAP_PX * worldPerPx)
      if (tool === 'move') {
        hd.group.position.copy(facePos)
        hd.group.quaternion.setFromUnitVectors(UNIT.y, d)
        hd.group.scale.setScalar(ARROW_PX * worldPerPx)
        toScreen(facePos, camera, w, h, hd.a)
        toScreen(facePos.clone().addScaledVector(d, ARROW_PX * worldPerPx), camera, w, h, hd.b)
      } else {
        const p = facePos.addScaledVector(d, BALL_PX * worldPerPx)
        hd.group.position.copy(p)
        hd.group.scale.setScalar(BALL_PX * worldPerPx)
        toScreen(p, camera, w, h, hd.a)
        hd.b.copy(hd.a)
      }
    }
  })

  // Pointer handling: hover highlight + drag. Capture phase on the canvas so a
  // grab on a handle never reaches R3F (which would select what's behind).
  useEffect(() => {
    const el = gl.domElement
    const mouse = new Vector2()

    const pick = (e: PointerEvent): Handle | null => {
      const r = el.getBoundingClientRect()
      mouse.set(e.clientX - r.left, e.clientY - r.top)
      let best: Handle | null = null
      let bestD = PICK_PX
      if (live.current.tool === 'rotate') {
        const c = frame.current.center, R = frame.current.ringR
        const p = new Vector3(), a = new Vector2(), b = new Vector2()
        for (const hd of handles) {
          const line = hd.group.children[0]
          const u = new Vector3(1, 0, 0).applyQuaternion(line.quaternion)
          const v = new Vector3(0, 1, 0).applyQuaternion(line.quaternion)
          for (let i = 0; i < 48; i++) {
            const t0 = (i / 48) * Math.PI * 2, t1 = ((i + 1) / 48) * Math.PI * 2
            p.copy(c).addScaledVector(u, Math.cos(t0) * R).addScaledVector(v, Math.sin(t0) * R)
            toScreen(p, camera, r.width, r.height, a)
            p.copy(c).addScaledVector(u, Math.cos(t1) * R).addScaledVector(v, Math.sin(t1) * R)
            toScreen(p, camera, r.width, r.height, b)
            const d = distToSegment(mouse, a, b)
            if (d < bestD) (bestD = d), (best = hd)
          }
        }
        return best
      }
      const radius = live.current.tool === 'scale' ? BALL_PX : 0
      for (const hd of handles) {
        const d = distToSegment(mouse, hd.a, hd.b) - radius
        if (d < bestD) (bestD = d), (best = hd)
      }
      return best
    }

    const setHover = (hd: Handle | null) => {
      if (frame.current.hovered === hd) return
      const prev = frame.current.hovered
      if (prev) prev.mats.forEach((m) => m.color.set(COLOR[prev.axis]))
      if (hd) hd.mats.forEach((m) => m.color.set(HOVER))
      frame.current.hovered = hd
      el.style.cursor = hd ? 'grab' : ''
      sceneApi.gizmo = hd ? { axis: hd.axis.toUpperCase() } : null
      invalidate()
    }

    const onHover = (e: PointerEvent) => {
      if (!dragging.current && e.buttons === 0) setHover(pick(e))
    }

    const rayFrom = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      return raycaster.ray
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const hd = pick(e)
      if (!hd) return
      e.stopImmediatePropagation()
      e.stopPropagation()
      dragging.current = true
      el.style.cursor = 'grabbing'
      const t = live.current.target
      const kind = live.current.tool
      const st = useStore.getState()
      const step = st.gridOn ? st.gridStep : null
      const rotStep = st.gridOn ? MathUtils.degToRad(st.rotateStepDeg) : null
      const rig = live.current.rig
      rig?.record()
      let changed = false
      // A set only scales as a whole (stretching turned pieces would skew them),
      // and no piece may leave the size limits of a single object.
      let lowK = 0
      let highK = Infinity
      for (const piece of rig?.ids ?? []) {
        const sc = registry.get(piece)?.scale
        if (!sc) continue
        lowK = Math.max(lowK, 0.05 / Math.min(sc.x, sc.y, sc.z))
        highK = Math.min(highK, 512 / Math.max(sc.x, sc.y, sc.z))
      }
      const start: TransformStart = captureStart(t)
      const q0 = t.quaternion.clone()
      const center0 = frame.current.center.clone()
      const base = (t.userData.baseSize as Vector3 | undefined) ?? new Vector3(1, 1, 1)
      const size0 = base.clone().multiply(t.scale)
      const bottom0 = box.setFromObject(t).min.y
      const dir =
        kind === 'scale'
          ? UNIT[hd.axis].clone().applyQuaternion(t.getWorldQuaternion(new Quaternion())).multiplyScalar(hd.sign)
          : UNIT[hd.axis].clone()
      const ray0 = rayFrom(e).clone()
      const t0 = closestT(center0, dir, ray0) ?? 0

      // rotation: angle of the mouse on the ring plane
      const n = UNIT[hd.axis]
      const u = new Vector3(), v = new Vector3()
      u.copy(Math.abs(n.y) < 0.9 ? UNIT.y : UNIT.x).cross(n).normalize()
      v.copy(n).cross(u)
      const angleOf = (ray: Raycaster['ray']) => {
        const denom = ray.direction.dot(n)
        if (Math.abs(denom) < 1e-4) return null
        const s = tmp.copy(center0).sub(ray.origin).dot(n) / denom
        const hit = ray.at(s, new Vector3()).sub(center0)
        return Math.atan2(hit.dot(v), hit.dot(u))
      }
      // Accumulate small wrapped steps so a full turn past ±180° stays continuous.
      let prevAngle = angleOf(ray0)
      let turned = 0

      let lastEv: PointerEvent = e
      let shift = e.shiftKey
      const onMove = (ev: PointerEvent) => {
        lastEv = ev
        shift = ev.shiftKey
        apply()
      }
      const apply = () => {
        const ray = rayFrom(lastEv)
        if (kind === 'move') {
          const t1 = closestT(center0, dir, ray)
          if (t1 === null) return
          const d = snap(t1 - t0, step)
          t.position.copy(start.position).addScaledVector(dir, d)
          showReadout(t, 'move', start, hd.axis.toUpperCase())
        } else if (kind === 'scale') {
          const t1 = closestT(center0, dir, ray)
          if (t1 === null) return
          let want = Math.max(MIN_SIZE, snap(size0[hd.axis] + (t1 - t0), step))
          if (shift || rig) {
            // Shift: keep proportions (Tinkercad-style). The dragged side's
            // opposite face stays put; no side may go under MIN_SIZE.
            const minK = MIN_SIZE / Math.min(size0.x, size0.y, size0.z)
            const k = Math.min(highK, Math.max(minK, lowK, want / size0[hd.axis]))
            want = size0[hd.axis] * k
            t.scale.copy(start.scale).multiplyScalar(k)
          } else {
            t.scale.copy(start.scale)
            t.scale[hd.axis] = want / base[hd.axis]
          }
          const grown = want - size0[hd.axis]
          t.position.copy(start.position).addScaledVector(dir, grown / 2)
          if ((shift || rig) && Math.abs(dir.y) < 0.5) {
            // Growing sideways must not sink the object into the floor.
            box.setFromObject(t)
            t.position.y += bottom0 - box.min.y
          }
          showReadout(
            t,
            'scale',
            start,
            shift || rig ? null : hd.axis.toUpperCase(),
            undefined,
            rig ? undefined : shift ? tr('⇧ proporção mantida') : tr('⇧ Shift: manter proporção'),
          )
        } else {
          const a1 = angleOf(ray)
          if (a1 === null || prevAngle === null) return
          const step1 = a1 - prevAngle
          turned += Math.atan2(Math.sin(step1), Math.cos(step1))
          prevAngle = a1
          const d = snap(turned, rotStep)
          t.quaternion.copy(q0).premultiply(qTmp.setFromAxisAngle(n, d))
          showReadout(t, 'rotate', start, hd.axis.toUpperCase(), MathUtils.radToDeg(d))
        }
        rig?.apply()
        changed = true
        invalidate()
      }
      // Pressing/releasing Shift mid-drag switches mode right away.
      const onShift = (ev: KeyboardEvent) => {
        if (ev.key !== 'Shift' || kind !== 'scale' || shift === ev.shiftKey) return
        shift = ev.shiftKey
        apply()
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('keydown', onShift)
        window.removeEventListener('keyup', onShift)
        dragging.current = false
        el.style.cursor = ''
        hideReadout()
        if (rig) {
          if (changed) commitPose(rig.ids)
        } else commitPose([live.current.id], t)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('keydown', onShift)
      window.addEventListener('keyup', onShift)
    }

    el.addEventListener('pointerdown', onDown, { capture: true })
    el.addEventListener('pointermove', onHover)
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true })
      el.removeEventListener('pointermove', onHover)
      setHover(null)
    }
  }, [handles, gl, camera, invalidate])

  return <primitive object={root} />
}
