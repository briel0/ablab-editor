import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { BufferGeometry, MathUtils, Float32BufferAttribute, Group, Mesh, PerspectiveCamera, Plane, Points, PointsMaterial, Raycaster, Vector3 } from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { useStore } from '../store'
import { ndcFromClient, raycastWorld } from './sceneApi'
import { materialFor } from './parts'
import { hideReadout, showReadoutAt, fmt } from './readout'
import { hint } from './hint'
import { cameraPhi, orbitTo, TOP_PHI, viewPivot, viewTop } from './cameraViews'
import { normalizeSketch, sketchGeometry, sketchProblem, SKETCH_MAX_POINTS } from './sketchGeometry'

// ✏️ Draw tool: click points on the ground (or on top of an object), close the
// outline, move the mouse up to give it height, click to finish.
// Everything here is imperative (refs + invalidate): no React state per move.

const CLOSE_PX = 14
const SHAPE_COLOR = '#a3a2a5'
const MIN_HEIGHT = 0.2


const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')

export function SketchTool() {
  const active = useStore((s) => s.tool === 'sketch')
  return active ? <SketchSession /> : null
}

function SketchSession() {
  const { scene, camera, gl, invalidate } = useThree()

  useEffect(() => {
    const canvas = gl.domElement
    const store = useStore.getState
    store().select(null)
    canvas.style.cursor = 'crosshair'

    // Draw from above (like Fusion/Tinkercad); tilt back for the height step,
    // since height can't be seen from the top. `tilt` is the child's own angle.
    const phi0 = cameraPhi()
    const tilt = MathUtils.clamp(phi0 < 0.3 ? 0.95 : phi0, 0.6, 1.25)
    viewTop()

    // ---- preview objects ----
    const group = new Group()
    scene.add(group)
    const lineMat = new LineMaterial({ color: 0xffd60a, linewidth: 4, depthTest: false, transparent: true })
    const line = new Line2(new LineGeometry(), lineMat)
    line.renderOrder = 999
    line.visible = false
    const dotMat = new PointsMaterial({ color: 0xffffff, size: 9, sizeAttenuation: false, depthTest: false, transparent: true })
    const dots = new Points(new BufferGeometry(), dotMat)
    dots.renderOrder = 1000
    const firstMat = new PointsMaterial({ color: 0x34c759, size: 14, sizeAttenuation: false, depthTest: false, transparent: true })
    const first = new Points(new BufferGeometry(), firstMat)
    first.renderOrder = 1001
    first.visible = false
    const preview = new Mesh(undefined, materialFor(SHAPE_COLOR))
    preview.visible = false
    group.add(preview, line, dots, first)

    // ---- state ----
    let pts: Vector3[] = []
    let plane: Plane | null = null
    let cursor: Vector3 | null = null
    let closing = false
    let phase: 'draw' | 'height' = 'draw'
    let shape: ReturnType<typeof normalizeSketch> | null = null
    let baseY = 0
    let height = 1
    let startClientY = 0
    let startHeight = 1

    const ray = new Raycaster()
    const tmp = new Vector3()
    const step = () => {
      const s = store()
      return s.gridOn ? s.gridStep : null
    }
    const snap = (v: number, st: number | null) => (st ? Math.round(v / st) * st : v)

    const drawHint = () =>
      hint(
        phase === 'height'
          ? '⬆️ Mexa o mouse pra cima ou pra baixo pra dar altura e clique pra terminar · Esc cancela'
          : pts.length === 0
            ? '✏️ Clique no chão ou em cima de um objeto pra marcar o primeiro ponto'
            : pts.length < 3
              ? '✏️ Clique pra marcar mais pontos · Backspace apaga o último · Esc cancela'
              : '✏️ Clique no ponto verde (ou aperte Enter) pra fechar a forma · Backspace apaga o último',
      )

    // Where the pointer lands. The first point picks the drawing height:
    // the ground, or the top face of whatever was clicked.
    function pointerPoint(e: PointerEvent): Vector3 | null {
      const ndc = ndcFromClient(e.clientX, e.clientY)
      if (!ndc) return null
      const st = step()
      if (!plane) {
        const hit = raycastWorld(ndc)
        if (!hit) return null
        tmp.set(0, 1, 0)
        if (hit.face) tmp.copy(hit.face.normal).transformDirection(hit.object.matrixWorld)
        if (tmp.y < 0.5) return null // side faces can't hold a drawing
        return new Vector3(snap(hit.point.x, st), hit.point.y, snap(hit.point.z, st))
      }
      ray.setFromCamera(ndc, camera)
      if (!ray.ray.intersectPlane(plane, tmp)) return null
      return new Vector3(snap(tmp.x, st), baseY, snap(tmp.z, st))
    }

    function nearFirst(e: PointerEvent) {
      if (pts.length < 3) return false
      const r = canvas.getBoundingClientRect()
      tmp.copy(pts[0]).project(camera)
      const sx = r.left + ((tmp.x + 1) / 2) * r.width
      const sy = r.top + ((1 - tmp.y) / 2) * r.height
      return Math.hypot(e.clientX - sx, e.clientY - sy) < CLOSE_PX
    }

    function setPoints(obj: Points, list: Vector3[]) {
      obj.geometry.dispose()
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(list.flatMap((p) => [p.x, p.y + 0.02, p.z]), 3))
      obj.geometry = g
    }

    function redraw() {
      lineMat.resolution.set(canvas.clientWidth, canvas.clientHeight)
      const path = phase === 'draw' && cursor ? [...pts, closing ? pts[0] : cursor] : [...pts, pts[0]]
      line.geometry.dispose()
      if (pts.length && path.length >= 2) {
        line.geometry = new LineGeometry().setPositions(path.flatMap((p) => [p.x, p.y + 0.02, p.z]))
        line.computeLineDistances()
        line.visible = true
      } else {
        line.geometry = new LineGeometry()
        line.visible = false
      }
      setPoints(dots, pts)
      setPoints(first, pts.slice(0, 1))
      first.visible = phase === 'draw' && pts.length > 0
      firstMat.size = closing ? 20 : 14

      if (phase === 'height' && shape) {
        preview.visible = true
        preview.scale.set(shape.w, height, shape.d)
        preview.position.set(shape.cx, baseY + height / 2, shape.cz)
        line.visible = false
        tmp.set(shape.cx, baseY + height, shape.cz)
        showReadoutAt(`<b>Altura</b><div><span class="ax ax-y">Y</span> ${fmt(height)}</div>`, tmp)
      } else {
        preview.visible = false
        const last = pts[pts.length - 1]
        if (last && cursor) {
          const end = closing ? pts[0] : cursor
          showReadoutAt(`<b>Lado</b><div>${fmt(last.distanceTo(end))}</div>`, end)
        } else hideReadout()
      }
      invalidate()
    }

    function reset() {
      pts = []
      plane = null
      closing = false
      phase = 'draw'
      shape = null
      drawHint()
      redraw()
    }

    function close() {
      const problem = sketchProblem(pts)
      if (problem) {
        store().showToast(problem)
        return
      }
      shape = normalizeSketch(pts)
      preview.geometry = sketchGeometry(shape.points)
      phase = 'height'
      closing = false
      orbitTo(new Vector3(shape.cx, baseY, shape.cz), tilt)
      height = startHeight = step() ?? 1
      startClientY = lastClientY
      drawHint()
      redraw()
    }

    function finish() {
      if (!shape) return
      const s = store()
      const id = s.add({
        kind: 'part',
        shape: 'sketch',
        points: shape.points,
        name: 'Forma',
        color: SHAPE_COLOR,
        position: [shape.cx, baseY + height / 2, shape.cz],
        rotation: [0, 0, 0],
        scale: [shape.w, height, shape.d],
        anchored: false,
      })
      reset()
      if (id) {
        // Hand over to Select so the new shape can be painted and moved.
        s.setTool('select')
        useStore.getState().select(id)
      }
    }

    let lastClientY = 0

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return // right/middle still drive the camera
      e.stopImmediatePropagation()
      e.preventDefault()
      lastClientY = e.clientY
      if (phase === 'height') return finish()
      if (nearFirst(e)) return close()
      const p = pointerPoint(e)
      if (!p) {
        if (!plane) store().showToast('Comece no chão ou em cima de um objeto.')
        return
      }
      if (pts.length && p.distanceTo(pts[pts.length - 1]) < 1e-3) return
      if (pts.length >= SKETCH_MAX_POINTS) {
        store().showToast(`Uma forma pode ter até ${SKETCH_MAX_POINTS} pontos.`)
        return
      }
      if (!plane) {
        baseY = p.y
        plane = new Plane(new Vector3(0, 1, 0), -baseY)
      }
      pts.push(p)
      cursor = p
      drawHint()
      redraw()
    }

    const onMove = (e: PointerEvent) => {
      lastClientY = e.clientY
      if (phase === 'height' && shape) {
        // Screen pixels -> world units at the shape's distance: works from any angle.
        const cam = camera as PerspectiveCamera
        tmp.set(shape.cx, baseY, shape.cz)
        const perPx = (2 * cam.position.distanceTo(tmp) * Math.tan(((cam.fov ?? 70) * Math.PI) / 360)) / canvas.clientHeight
        const raw = startHeight + (startClientY - e.clientY) * perPx
        height = Math.max(MIN_HEIGHT, snap(raw, step()) || MIN_HEIGHT)
        redraw()
        return
      }
      closing = nearFirst(e)
      cursor = closing ? pts[0] : (pointerPoint(e) ?? cursor)
      if (pts.length) redraw()
    }

    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const k = e.key
      if (k === 'Enter') {
        if (phase === 'height') finish()
        else if (pts.length) close()
      } else if (k === 'Backspace' || k === 'Delete') {
        if (phase === 'draw' && pts.length) {
          pts.pop()
          if (!pts.length) plane = null
          drawHint()
          redraw()
        }
      } else if (k === 'Escape') {
        const wasHeight = phase === 'height'
        if (pts.length || wasHeight) reset()
        else store().setTool('select')
        if (wasHeight) viewTop()
      } else return
      e.preventDefault()
      e.stopImmediatePropagation() // keep global Delete/Esc shortcuts out of it
    }

    canvas.addEventListener('pointerdown', onDown, { capture: true })
    canvas.addEventListener('pointermove', onMove)
    window.addEventListener('keydown', onKey, { capture: true })
    drawHint()

    return () => {
      canvas.removeEventListener('pointerdown', onDown, { capture: true })
      canvas.removeEventListener('pointermove', onMove)
      window.removeEventListener('keydown', onKey, { capture: true })
      canvas.style.cursor = ''
      scene.remove(group)
      line.geometry.dispose()
      dots.geometry.dispose()
      first.geometry.dispose()
      lineMat.dispose()
      dotMat.dispose()
      firstMat.dispose()
      hideReadout()
      hint(null)
      // Left while still looking from the top: tilt back to a 3D view.
      if (cameraPhi() < TOP_PHI + 0.2) orbitTo(viewPivot(), tilt)
      invalidate()
    }
  }, [scene, camera, gl, invalidate])

  return null
}
