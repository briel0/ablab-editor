import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, Group, MathUtils, Mesh, MeshBasicMaterial, SphereGeometry, Vector2, Vector3 } from 'three'
import type { Object3D, PerspectiveCamera } from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { useStore } from '../store'
import { ndcFromClient, raycastWorld, registry, sceneApi } from './sceneApi'
import { boxEdges } from './Selection'
import { hint } from './hint'
import { t } from '../i18n'

// 📏 Align (L), Tinkercad-style but with one selected object: pick a guide
// object, then 9 dots appear (start / middle / end on X, Y and Z). Hovering
// a dot previews the move; clicking it lines the selected object up with the
// guide (min to min, center to center, max to max), using world bounds.
// Everything is imperative (refs + invalidate): no React state per move.

type AxisName = 'x' | 'y' | 'z'
const AXES: AxisName[] = ['x', 'y', 'z']
const COLOR: Record<AxisName, string> = { x: '#ff3b30', y: '#34c759', z: '#2f7fff' }
const HOVER = '#ffd60a'
const GUIDE_COLOR = '#ffffff'

const DOT_PX = 8 // dot radius on screen
const GAP_PX = 22 // distance from the bounds to the guide lines
const PICK_PX = 14

const dotGeo = new SphereGeometry(1, 14, 10)

interface Dot {
  axis: AxisName
  k: 0 | 1 | 2 // 0 = min, 1 = center, 2 = max
  mesh: Mesh
  mat: MeshBasicMaterial
  screen: Vector2
}

const boxValue = (b: Box3, axis: AxisName, k: number) =>
  k === 0 ? b.min[axis] : k === 2 ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2

/** Id of the world object that owns a raycast hit, if any. */
function ownerId(o: Object3D | null): string | null {
  for (; o; o = o.parent) for (const [id, root] of registry) if (root === o) return id
  return null
}

export function AlignTool() {
  const on = useStore((s) => s.align !== null && s.selectedId !== null)
  return on ? <AlignSession /> : null
}

function AlignSession() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  const selectedId = useStore((s) => s.selectedId) as string
  const refId = useStore((s) => s.align?.refId ?? null)

  const v = useMemo(() => {
    const root = new Group()
    const lineMat = new LineMaterial({ color: GUIDE_COLOR, linewidth: 2, depthTest: false, transparent: true })
    const lines = new LineSegments2(new LineSegmentsGeometry(), lineMat)
    lines.renderOrder = 998
    lines.frustumCulled = false
    lines.raycast = () => {}
    root.add(lines)
    const dots: Dot[] = []
    for (const axis of AXES) {
      for (const k of [0, 1, 2] as const) {
        const mat = new MeshBasicMaterial({ color: COLOR[axis], depthTest: false, transparent: true, toneMapped: false })
        const mesh = new Mesh(dotGeo, mat)
        mesh.renderOrder = 1000
        mesh.raycast = () => {}
        root.add(mesh)
        dots.push({ axis, k, mesh, mat, screen: new Vector2() })
      }
    }
    // 12 box edges (guide outline) + 3 guide lines = 15 segments
    const pts = new Float32Array(90)
    return { root, lines, lineMat, dots, pts, last: new Float32Array(90), hovered: null as Dot | null }
  }, [])

  useEffect(
    () => () => {
      v.lineMat.dispose()
      v.lines.geometry.dispose()
      v.dots.forEach((d) => d.mat.dispose())
    },
    [v],
  )

  useEffect(() => {
    v.lineMat.resolution.set(size.width, size.height)
    invalidate()
  }, [v, size, invalidate])

  // Hint + cursor follow the phase.
  useEffect(() => {
    hint(
      refId
        ? t('📏 Clique numa bolinha para alinhar pelo começo, meio ou fim.\nClique em outro objeto para trocar o guia. Esc termina.')
        : t('📏 Clique no objeto que vai servir de guia. (Esc cancela)'),
    )
    gl.domElement.style.cursor = refId ? '' : 'crosshair'
    invalidate()
  }, [refId, gl, invalidate])

  useEffect(
    () => () => {
      hint(null)
      gl.domElement.style.cursor = ''
    },
    [gl],
  )

  // Bounds of both objects -> dots and guide lines. Runs only on rendered
  // frames (demand mode); the line buffer is rebuilt only when it changed.
  const selBox = useMemo(() => new Box3(), [])
  const refBox = useMemo(() => new Box3(), [])
  const union = useMemo(() => new Box3(), [])
  const center = useMemo(() => new Vector3(), [])
  const p = useMemo(() => new Vector3(), [])

  useFrame(() => {
    const sel = registry.get(selectedId)
    const ref = refId ? registry.get(refId) : null
    v.root.visible = !!(sel && ref)
    if (!sel || !ref) return
    selBox.setFromObject(sel)
    refBox.setFromObject(ref)
    union.copy(selBox).union(refBox)
    union.getCenter(center)

    const h = size.height
    const worldPerPx = (2 * camera.position.distanceTo(center) * Math.tan(MathUtils.degToRad(camera.fov / 2))) / h
    const gap = GAP_PX * worldPerPx

    // Lines go on the sides facing the camera, just outside the bounds.
    const sx = camera.position.x >= center.x ? 1 : -1
    const sz = camera.position.z >= center.z ? 1 : -1
    const y0 = union.min.y
    const xLineZ = (sz > 0 ? union.max.z : union.min.z) + sz * gap
    const zLineX = (sx > 0 ? union.max.x : union.min.x) + sx * gap
    const yLineX = (sx > 0 ? union.min.x : union.max.x) - sx * gap

    for (const d of v.dots) {
      const val = boxValue(refBox, d.axis, d.k)
      if (d.axis === 'x') p.set(val, y0, xLineZ)
      else if (d.axis === 'z') p.set(zLineX, y0, val)
      else p.set(yLineX, val, xLineZ)
      d.mesh.position.copy(p)
      d.mesh.scale.setScalar(DOT_PX * worldPerPx)
      p.project(camera)
      d.screen.set(((p.x + 1) / 2) * size.width, ((1 - p.y) / 2) * h)
    }

    const pts = v.pts
    boxEdges(refBox, pts)
    pts.set([union.min.x, y0, xLineZ, union.max.x, y0, xLineZ], 72)
    pts.set([zLineX, y0, union.min.z, zLineX, y0, union.max.z], 78)
    pts.set([yLineX, union.min.y, xLineZ, yLineX, union.max.y, xLineZ], 84)
    let same = true
    for (let i = 0; i < 90 && same; i++) same = pts[i] === v.last[i]
    if (!same) {
      v.last.set(pts)
      v.lines.geometry.setPositions(pts)
    }
  })

  // Pointer handling, capture phase on the canvas so our clicks never reach
  // R3F (which would select what's under the mouse).
  useEffect(() => {
    const el = gl.domElement
    const store = useStore.getState
    const mouse = new Vector2()
    const box = new Box3()
    const box2 = new Box3()

    const pickDot = (e: PointerEvent): Dot | null => {
      if (!store().align?.refId) return null
      const r = el.getBoundingClientRect()
      mouse.set(e.clientX - r.left, e.clientY - r.top)
      let best: Dot | null = null
      let bestD = PICK_PX
      for (const d of v.dots) {
        const dist = mouse.distanceTo(d.screen)
        if (dist < bestD) {
          bestD = dist
          best = d
        }
      }
      return best
    }

    // Puts the previewed object back where the store says it is. Remembers
    // the id: the selection may already be gone when the session closes.
    let previewed: string | null = null
    const restore = () => {
      if (!previewed) return
      const obj = store().objects[previewed]
      const o = registry.get(previewed)
      if (obj && o) o.position.fromArray(obj.position)
      previewed = null
    }

    // Moves the selected Object3D so it lines up with the guide on `d`.
    const preview = (d: Dot) => {
      const s = store()
      const sel = s.selectedId ? registry.get(s.selectedId) : null
      const ref = s.align?.refId ? registry.get(s.align.refId) : null
      if (!sel || !ref) return
      previewed = s.selectedId
      box.setFromObject(sel)
      box2.setFromObject(ref)
      sel.position[d.axis] += boxValue(box2, d.axis, d.k) - boxValue(box, d.axis, d.k)
    }

    const setHover = (d: Dot | null) => {
      if (v.hovered === d) return
      if (v.hovered) v.hovered.mat.color.set(COLOR[v.hovered.axis])
      restore()
      if (d) {
        d.mat.color.set(HOVER)
        preview(d)
      }
      v.hovered = d
      el.style.cursor = d ? 'pointer' : store().align?.refId ? '' : 'crosshair'
      // Tells the Canvas not to treat a click here as "clicked on nothing".
      sceneApi.gizmo = d ? { axis: d.axis.toUpperCase() } : null
      invalidate()
    }

    const onHover = (e: PointerEvent) => {
      if (e.buttons === 0) setHover(pickDot(e))
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const s = store()
      const d = pickDot(e)
      if (d && s.selectedId) {
        e.stopImmediatePropagation()
        const obj = s.objects[s.selectedId]
        const sel = registry.get(s.selectedId)
        if (!obj || !sel) return
        if (obj.anchored) {
          restore()
          s.showToast(t('Esse objeto está travado 🔒. Destrave para alinhar.'))
          return
        }
        restore()
        preview(d)
        previewed = null // committed: the store now has this position
        const { x, y, z } = sel.position
        if (x !== obj.position[0] || y !== obj.position[1] || z !== obj.position[2]) {
          s.update(s.selectedId, { position: [x, y, z] })
        }
        return
      }
      const point = ndcFromClient(e.clientX, e.clientY)
      const id = point ? ownerId(raycastWorld(point)?.object ?? null) : null
      if (!id) {
        // Clicked on nothing: leave align mode and let the click do its usual thing.
        s.setAlign(null)
        return
      }
      e.stopImmediatePropagation()
      e.stopPropagation()
      if (id !== s.selectedId && id !== s.align?.refId) s.setAlign({ refId: id })
    }

    el.addEventListener('pointerdown', onDown, { capture: true })
    el.addEventListener('pointermove', onHover)
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true })
      el.removeEventListener('pointermove', onHover)
      setHover(null)
      sceneApi.gizmo = null
    }
  }, [v, gl, invalidate])

  return <primitive object={v.root} />
}
