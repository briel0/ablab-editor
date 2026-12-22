import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import {
  BufferGeometry, DoubleSide, MathUtils, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  Plane, Points, PointsMaterial, Raycaster, Vector3,
} from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { useStore } from '../store'
import { setSketchHistory } from '../actions'
import type { SketchMode } from '../store'
import { ndcFromClient, raycastWorld } from './sceneApi'
import { materialFor } from './parts'
import { hideReadout, showReadoutAt, fmt } from './readout'
import { hint } from './hint'
import { cameraPhi, orbitTo, TOP_PHI, viewPivot, viewTop } from './cameraViews'
import {
  flatGeometry, normalizeProfile, profilePoints, sketchGeometry, sketchProblem,
  PROFILE_MAX_PIECES, PROFILE_MAX_POINTS, SKETCH_MAX_POINTS,
} from './sketchGeometry'
import type { Profile } from './sketchGeometry'
import { dragHandle, draftFrom, handles, inside, isCenter, moveDraft, outline } from './sketchShapes'
import type { Draft, P2 } from './sketchShapes'
import { addStroke, combine, profileEdges } from './sketchPlanar'
import type { Segment } from './sketchPlanar'
import { t } from '../i18n'

// ✏️ Draw tool, Fusion style but simple: a sketch collects shapes on one
// plane (the ground, or the top of whatever the first click hit). Each shape
// either joins the sketch or cuts a hole in it ("Juntar" / "Furar"); then
// "Dar altura" (Enter) extrudes the whole sketch into one piece.
// Shapes: free lines (click points, close on the green one), or ready ones
// with two clicks (rectangle: corner + corner; circle/polygon: center + size).
// A line can also be left open (Enter, or a click on its last point): it stays
// in the sketch, and whatever the lines close, among themselves or against the
// shapes, becomes part of it (sketchPlanar.ts).
// Lines that close nothing are only guides: they vanish when the sketch ends.
// A finished shape stays loose (a "draft") so it can be placed just right:
// drag inside to move it, pull its points to reshape. A click without
// dragging (or Enter) puts it in the sketch. While drawing lines, the points
// already marked can be dragged too.
// Joining and cutting are 2D (polygon-clipping, loaded with this tool only),
// so the result is still one mesh: no 3D CSG.
// Everything here is imperative (refs + invalidate): no React state per move.

const CLOSE_PX = 14
// The pointer has to travel this far for a press to count as a drag.
const DRAG_PX = 4
const SHAPE_COLOR = '#a3a2a5'
const MIN_HEIGHT = 0.2
// Near the horizon the wall hit runs off to huge heights; keep it sane.
const MAX_HEIGHT = 50
// A line that closes by itself leaves the child's "Enter to finish it" hanging:
// pressed this soon after, it must not jump to the height step.
const CLOSE_GRACE_MS = 1500
const ADD_COLOR = 0xffd60a
const CUT_COLOR = 0xff5a5a

const MODE_KEYS: Record<string, SketchMode> = { l: 'lines', r: 'rect', c: 'circle', p: 'polygon' }

/** What Ctrl+Z / Ctrl+Y walk through. */
type Sketch = { shapes: Profile; lines: Segment[] }

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')

export default function SketchTool() {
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
    // The shape being drawn.
    const lineMat = new LineMaterial({ color: ADD_COLOR, linewidth: 4, depthTest: false, transparent: true })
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
    // The sketch so far: light blue fill + outline.
    const fillMat = new MeshBasicMaterial({ color: 0x3da5ff, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide })
    const fill = new Mesh(new BufferGeometry(), fillMat)
    fill.renderOrder = 997
    const edgeMat = new LineMaterial({ color: 0x1e6fd9, linewidth: 3, depthTest: false, transparent: true })
    const edge = new LineSegments2(new LineSegmentsGeometry(), edgeMat)
    edge.renderOrder = 998
    edge.visible = false
    // The extruded piece, during the height step.
    const preview = new Mesh(undefined, materialFor(SHAPE_COLOR))
    preview.visible = false
    // Open lines, and their ends (where another line can connect).
    const openMat = new LineMaterial({ color: ADD_COLOR, linewidth: 2, depthTest: false, transparent: true })
    const open = new LineSegments2(new LineSegmentsGeometry(), openMat)
    open.renderOrder = 998
    open.visible = false
    const endMat = new PointsMaterial({ color: ADD_COLOR, size: 8, sizeAttenuation: false, depthTest: false, transparent: true })
    const ends = new Points(new BufferGeometry(), endMat)
    ends.renderOrder = 999
    group.add(fill, edge, open, ends, preview, line, dots, first)

    // ---- state ----
    let pts: Vector3[] = [] // free lines being drawn
    let anchor: Vector3 | null = null // ready shapes: the first click
    let draft: Draft | null = null // finished, not in the sketch yet
    const draftPast: Draft[] = [] // Ctrl+Z takes back one drag at a time
    // A press on the draft (handle number, or 'body') or on a line point.
    type Press = { x: number; y: number; at: P2; moved: boolean } & (
      | { on: 'draft'; handle: number | 'body'; from: Draft }
      | { on: 'point'; index: number }
    )
    let press: Press | null = null
    let sketch: Profile = [] // world x/z
    let lines: Segment[] = [] // open lines of the sketch, world x/z
    const history: Sketch[] = [] // Ctrl+Z / Backspace take the last step back
    const future: Sketch[] = [] // Ctrl+Y puts it again
    let plane: Plane | null = null
    let cursor: Vector3 | null = null
    let closing = false
    let closedAt = 0 // when a line last closed a shape by itself
    let phase: 'draw' | 'height' = 'draw'
    let shape: ReturnType<typeof normalizeProfile> | null = null
    let baseY = 0
    let height = 1

    const mode = () => store().sketchMode
    const cutting = () => store().sketchOp === 'cut'
    const drawing = () => pts.length > 0 || anchor !== null || draft !== null
    const empty = () => !sketch.length && !lines.length
    const snapshot = (): Sketch => ({ shapes: sketch, lines })

    const ray = new Raycaster()
    const tmp = new Vector3()
    const step = () => {
      const s = store()
      return s.gridOn ? s.gridStep : null
    }
    const snap = (v: number, st: number | null) => (st ? Math.round(v / st) * st : v)

    const at = (v: Vector3): P2 => [v.x, v.z]
    const onPlane = ([x, z]: P2) => new Vector3(x, baseY, z)
    /** The ready shape between the first click and the pointer. */
    function sized(a: Vector3, c: Vector3): Draft {
      const m = mode()
      return draftFrom(m === 'lines' ? 'rect' : m, at(a), at(c), step())
    }

    const START_HINT: Record<SketchMode, string> = {
      lines: t('Clique pra marcar o primeiro ponto'),
      rect: t('Clique num canto do retângulo'),
      circle: t('Clique onde fica o centro do círculo'),
      polygon: t('Clique onde fica o centro do polígono'),
    }
    function drawHint() {
      if (phase === 'height') {
        return hint(t('⬆️ Mexa o mouse pra cima ou pra baixo pra dar altura e clique pra terminar\nEsc volta ao desenho'))
      }
      const verb = cutting() ? t('🕳️ Furar:') : '✏️'
      const m = mode()
      let text: string
      if (draft) {
        text = t('{verb} arraste pra mover ou puxe os pontos pra ajustar\nClique fora (ou Enter) pra confirmar', { verb })
      } else if (m === 'lines' && pts.length) {
        text =
          pts.length < 2
            ? t('{verb} clique pra marcar mais pontos\nArraste um ponto pra mover · Backspace apaga o último', { verb })
            : pts.length < 3
              ? t('{verb} clique pra marcar mais pontos\nPra soltar a linha: Enter ou clique de novo no último ponto', { verb })
              : t('{verb} clique no ponto verde pra fechar a forma\nPra soltar a linha: Enter ou clique de novo no último ponto', { verb })
      } else if (anchor) {
        text = m === 'rect' ? t('{verb} clique no canto oposto\nEsc cancela', { verb }) : t('{verb} clique pra escolher o tamanho\nEsc cancela', { verb })
      } else if (empty()) {
        text = t('✏️ {start} (no chão ou em cima de um objeto)', { start: START_HINT[m] })
      } else if (!sketch.length) {
        text = t('{verb} {start}\nJunte as pontas das linhas pra fechar uma forma', { verb, start: START_HINT[m].toLowerCase() })
      } else {
        text = t('{verb} {start}\nEnter dá altura · Ctrl+Z desfaz a última forma', { verb, start: START_HINT[m].toLowerCase() })
      }
      hint(text)
    }

    // Where the pointer lands. The sketch's first click picks the drawing
    // height: the ground, or the top face of whatever was clicked.
    function pointerPoint(e: PointerEvent): Vector3 | null {
      const ndc = ndcFromClient(e.clientX, e.clientY)
      if (!ndc) return null
      const st = step()
      // A line's end pulls the pointer in, even off the grid.
      if (mode() === 'lines') {
        const end = lines.flat().map(onPlane).find((v) => screenDist(e, v) < CLOSE_PX)
        if (end) return end
      }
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

    function screenDist(e: PointerEvent, v: Vector3) {
      const r = canvas.getBoundingClientRect()
      tmp.copy(v).project(camera)
      const sx = r.left + ((tmp.x + 1) / 2) * r.width
      const sy = r.top + ((1 - tmp.y) / 2) * r.height
      return Math.hypot(e.clientX - sx, e.clientY - sy)
    }
    const nearFirst = (e: PointerEvent) => pts.length >= 3 && screenDist(e, pts[0]) < CLOSE_PX

    /** The closest of these points under the pointer, or -1. */
    function pointAt(e: PointerEvent, list: Vector3[]) {
      let best = -1
      let dist = CLOSE_PX
      list.forEach((v, i) => {
        const d = screenDist(e, v)
        if (d < dist) {
          best = i
          dist = d
        }
      })
      return best
    }

    /** Where the pointer meets the drawing plane, off the grid. */
    function rawPoint(e: PointerEvent): P2 | null {
      const ndc = ndcFromClient(e.clientX, e.clientY)
      if (!ndc || !plane) return null
      ray.setFromCamera(ndc, camera)
      return ray.ray.intersectPlane(plane, tmp) ? [tmp.x, tmp.z] : null
    }

    function draftHit(e: PointerEvent, d: Draft): number | 'body' | null {
      const sides = store().polygonSides
      const h = pointAt(e, handles(d, sides).map(onPlane))
      if (h >= 0) return h
      const p = rawPoint(e)
      return p && inside(p, outline(d, sides)) ? 'body' : null
    }

    function setPoints(obj: Points, list: Vector3[]) {
      obj.geometry.dispose()
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(list.flatMap((p) => [p.x, p.y + 0.02, p.z]), 3))
      obj.geometry = g
    }

    // Redraws the sketch's fill and outline (only when the sketch changes).
    function showSketch() {
      fill.geometry.dispose()
      edge.geometry.dispose()
      if (!sketch.length) {
        fill.geometry = new BufferGeometry()
        edge.geometry = new LineSegmentsGeometry()
        edge.visible = false
      } else {
        fill.geometry = flatGeometry(sketch)
        fill.position.y = baseY + 0.01
        const seg: number[] = []
        for (const ring of sketch.flat()) {
          ring.forEach(([x, z], i) => {
            const [x2, z2] = ring[(i + 1) % ring.length]
            seg.push(x, baseY + 0.02, z, x2, baseY + 0.02, z2)
          })
        }
        edge.geometry = new LineSegmentsGeometry().setPositions(seg)
        edge.visible = true
      }
      open.geometry.dispose()
      open.geometry = new LineSegmentsGeometry()
      if (lines.length) {
        open.geometry.setPositions(lines.flatMap((s) => s.flatMap(([x, z]) => [x, baseY + 0.02, z])))
      }
      setPoints(ends, lines.flat().map(onPlane))
    }

    function syncUndo() {
      const canUndo = phase === 'height' || drawing() || history.length > 0
      const canRedo = phase === 'draw' && !drawing() && future.length > 0
      const hasShapes = sketch.length > 0 || draft !== null
      const s = store()
      if (s.sketchCanUndo !== canUndo || s.sketchCanRedo !== canRedo || s.sketchHasShapes !== hasShapes)
        useStore.setState({ sketchCanUndo: canUndo, sketchCanRedo: canRedo, sketchHasShapes: hasShapes })
    }

    function redraw() {
      syncUndo()
      lineMat.resolution.set(canvas.clientWidth, canvas.clientHeight)
      edgeMat.resolution.set(canvas.clientWidth, canvas.clientHeight)
      openMat.resolution.set(canvas.clientWidth, canvas.clientHeight)
      lineMat.color.set(cutting() ? CUT_COLOR : ADD_COLOR)
      const inDraw = phase === 'draw'
      fill.visible = edge.visible = inDraw && sketch.length > 0
      open.visible = inDraw && lines.length > 0
      ends.visible = inDraw && lines.length > 0
      const sides = store().polygonSides
      const loose = inDraw ? (draft ?? (anchor && cursor ? sized(anchor, cursor) : null)) : null
      const ready = loose ? outline(loose, sides).map(onPlane) : null
      const path = ready
        ? ready.length
          ? [...ready, ready[0]]
          : []
        : inDraw && cursor && pts.length
          ? [...pts, closing ? pts[0] : cursor]
          : []
      line.geometry.dispose()
      if (path.length >= 2) {
        line.geometry = new LineGeometry().setPositions(path.flatMap((p) => [p.x, p.y + 0.03, p.z]))
        line.computeLineDistances()
        line.visible = true
      } else {
        line.geometry = new LineGeometry()
        line.visible = false
      }
      dotMat.size = draft ? 12 : 9
      setPoints(dots, !inDraw ? [] : draft ? handles(draft, sides).map(onPlane) : anchor ? [anchor] : pts)
      setPoints(first, inDraw ? pts.slice(0, 1) : [])
      first.visible = inDraw && pts.length > 0
      firstMat.size = closing ? 20 : 14

      if (phase === 'height' && shape) {
        preview.visible = true
        preview.scale.set(shape.w, height, shape.d)
        preview.position.set(shape.cx, baseY + height / 2, shape.cz)
        tmp.set(shape.cx, baseY + height, shape.cz)
        showReadoutAt(`<b>${t('Altura')}</b><div><span class="ax ax-y">Y</span> ${fmt(height)}</div>`, tmp)
      } else if (loose && loose.kind !== 'lines') {
        preview.visible = false
        if (loose.kind === 'rect') {
          const w = Math.abs(loose.c[0] - loose.a[0]), d = Math.abs(loose.c[1] - loose.a[1])
          showReadoutAt(
            `<b>${t('Tamanho')}</b><div><span class="ax ax-x">X</span> ${fmt(w)}</div><div><span class="ax ax-z">Z</span> ${fmt(d)}</div>`,
            onPlane(loose.c),
          )
        } else showReadoutAt(`<b>${t('Raio')}</b><div>${fmt(loose.r)}</div>`, onPlane(handles(loose, sides)[loose.kind === 'circle' ? 2 : 1]))
      } else {
        preview.visible = false
        const last = pts[pts.length - 1]
        if (!draft && last && cursor) {
          const end = closing ? pts[0] : cursor
          showReadoutAt(`<b>${t('Lado')}</b><div>${fmt(last.distanceTo(end))}</div>`, end)
        } else hideReadout()
      }
      invalidate()
    }

    /** Drops the shape being drawn (the sketch stays). */
    function dropShape() {
      pts = []
      anchor = null
      draft = null
      draftPast.length = 0
      press = null
      closing = false
      canvas.style.cursor = 'crosshair'
    }

    function cancelShape() {
      dropShape()
      if (empty()) plane = null
      drawHint()
      redraw()
    }

    function setSketch(next: Sketch) {
      sketch = next.shapes
      lines = next.lines
      if (empty() && !drawing()) plane = null
      else plane ??= new Plane(new Vector3(0, 1, 0), -baseY) // back from Ctrl+Y
      showSketch()
      drawHint()
      redraw()
    }

    /** The sketch with this outline joined or cut; null (and why) if it can't. */
    function withShape(outline: Vector3[]): Profile | null {
      const problem = sketchProblem(outline)
      if (problem) {
        store().showToast(problem)
        return null
      }
      if (cutting() && !sketch.length) {
        store().showToast(t('Primeiro desenhe uma forma no Juntar. Depois dá pra furar ela.'))
        return null
      }
      return fits(combine(sketch, [outline.map(at)], cutting()))
    }

    /** `next`, if the sketch can hold it; otherwise null (and why). */
    function fits(next: Profile | null): Profile | null {
      const problem = !next
        ? t('Não consegui juntar essas formas. Tente desenhar um pouco diferente.')
        : !next.length && sketch.length
          ? t('Esse furo apagou a forma toda! Tente um furo menor.')
          : next.length > PROFILE_MAX_PIECES || profilePoints(next) > PROFILE_MAX_POINTS
            ? t('Esse desenho ficou cheio demais! Dê altura nele e comece outro.')
            : null
      if (problem) store().showToast(problem)
      return problem ? null : next
    }

    /** One undo step: the drawing goes on from here. */
    function change(next: Sketch) {
      history.push(snapshot())
      future.length = 0
      dropShape()
      setSketch(next)
    }

    function addShape(outline: Vector3[]): boolean {
      const next = withShape(outline)
      if (next) change({ shapes: next, lines })
      return !!next
    }

    const segmentsOf = (list: Vector3[]) => list.slice(1).map((p, i): Segment => [at(list[i]), at(p)])

    /** Leaves the line open; whatever it closes is a shape. */
    function finishLine() {
      if (pts.length < 2) return cancelShape()
      const result = addStroke(sketch, lines, segmentsOf(pts), cutting())
      const shapes = result && fits(result.shapes)
      // If it can't be done the line is still kept, and the shapes as they were.
      change({ shapes: shapes ?? sketch, lines: shapes ? result.lines : [...lines, ...segmentsOf(pts)] })
      if (cutting() && !sketch.length && result?.closed) {
        store().showToast(t('Primeiro desenhe uma forma no Juntar. Depois dá pra furar ela.'))
      }
    }

    /** A shape was finished: leave it loose so it can still be adjusted. */
    function propose(d: Draft): boolean {
      const problem =
        sketchProblem(outline(d, store().polygonSides).map(onPlane)) ??
        (cutting() && !sketch.length ? t('Primeiro desenhe uma forma no Juntar. Depois dá pra furar ela.') : null)
      if (problem) {
        store().showToast(problem)
        return false
      }
      dropShape()
      draft = d
      drawHint()
      redraw()
      return true
    }

    /** Puts the loose shape in the sketch (false: it can't go in as it is). */
    const commit = () => !!draft && addShape(outline(draft, store().polygonSides).map(onPlane))

    const wall = new Plane()
    const wallNormal = new Vector3()
    /** Height above the base under the mouse, on a wall through the piece. */
    function heightAt(e: PointerEvent): number | null {
      if (!shape) return null
      const ndc = ndcFromClient(e.clientX, e.clientY)
      if (!ndc) return null
      ray.setFromCamera(ndc, camera)
      camera.getWorldDirection(wallNormal)
      wallNormal.y = 0
      if (wallNormal.lengthSq() < 1e-6) return null // looking straight down
      tmp.set(shape.cx, baseY, shape.cz)
      wall.setFromNormalAndCoplanarPoint(wallNormal.normalize(), tmp)
      if (!ray.ray.intersectPlane(wall, tmp)) return null
      return tmp.y - baseY
    }

    /** "Dar altura": the whole sketch becomes the piece to extrude. */
    function toHeight() {
      if (draft && !commit()) return
      if (pts.length) finishLine()
      if (drawing()) return
      if (!sketch.length) {
        if (lines.length) store().showToast(t('Junte as pontas das linhas pra fechar uma forma e dar altura.'))
        return
      }
      shape = normalizeProfile(sketch)
      if (shape.w < 0.1 || shape.d < 0.1) {
        store().showToast(t('A forma ficou fininha demais. Abra mais os pontos.'))
        return
      }
      preview.geometry = sketchGeometry(shape.profile)
      phase = 'height'
      orbitTo(new Vector3(shape.cx, baseY, shape.cz), tilt)
      height = step() ?? 1
      drawHint()
      redraw()
    }

    function backToSketch() {
      phase = 'draw'
      shape = null
      viewTop()
      drawHint()
      redraw()
    }

    function finish() {
      if (!shape) return
      const s = store()
      const id = s.add({
        kind: 'part',
        shape: 'sketch',
        profile: shape.profile,
        name: t('Forma'),
        color: SHAPE_COLOR,
        position: [shape.cx, baseY + height / 2, shape.cz],
        rotation: [0, 0, 0],
        scale: [shape.w, height, shape.d],
        anchored: false,
      })
      phase = 'draw'
      shape = null
      history.length = 0
      future.length = 0
      setSketch({ shapes: [], lines: [] })
      if (id) {
        // Hand over to Select so the new piece can be painted and moved.
        s.setTool('select')
        useStore.getState().select(id)
      }
    }

    /** Is the point on an open line or on a side of the sketch? */
    const touches = (v: Vector3) =>
      [...lines, ...profileEdges(sketch)].some(([a, b]) => {
        const dx = b[0] - a[0], dz = b[1] - a[1]
        const k = MathUtils.clamp(((v.x - a[0]) * dx + (v.z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1)
        return Math.hypot(v.x - a[0] - dx * k, v.z - a[1] - dz * k) < 1e-3
      })

    /** A click on empty ground: the first or next point of a shape. */
    function place(e: PointerEvent) {
      const p = pointerPoint(e)
      if (!p) {
        if (!plane) store().showToast(t('Comece no chão ou em cima de um objeto.'))
        return
      }
      if (!plane) {
        baseY = p.y
        plane = new Plane(new Vector3(0, 1, 0), -baseY)
      }
      if (mode() !== 'lines') {
        if (!anchor) {
          anchor = cursor = p
          drawHint()
          redraw()
        } else if (!propose(sized(anchor, p))) redraw() // too small: keep the first click
        return
      }
      if (pts.length && p.distanceTo(pts[pts.length - 1]) < 1e-3) return
      if (pts.length >= SKETCH_MAX_POINTS) {
        store().showToast(t('Uma forma pode ter até {n} pontos.', { n: SKETCH_MAX_POINTS }))
        return
      }
      pts.push(p)
      cursor = p
      // Reaching another line or a shape may close an area: then it is done.
      if (pts.length > 1 && touches(p) && addStroke(sketch, lines, segmentsOf(pts), cutting())?.changed) {
        finishLine()
        closedAt = performance.now()
        return
      }
      drawHint()
      redraw()
    }

    function startPress(e: PointerEvent, target: { on: 'draft'; handle: number | 'body'; from: Draft } | { on: 'point'; index: number }) {
      const start = rawPoint(e)
      if (!start) return
      press = { ...target, x: e.clientX, y: e.clientY, at: start, moved: false }
      canvas.setPointerCapture(e.pointerId)
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return // right/middle still drive the camera
      closedAt = 0
      e.stopImmediatePropagation()
      e.preventDefault()
      if (phase === 'height') return finish()
      if (draft) {
        const handle = draftHit(e, draft)
        if (handle !== null) return startPress(e, { on: 'draft', handle, from: draft })
        if (!commit()) return
      } else if (mode() === 'lines') {
        const index = pointAt(e, pts)
        if (index >= 0) return startPress(e, { on: 'point', index })
      }
      place(e)
    }

    function drag(e: PointerEvent, p: Press) {
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_PX) return
      p.moved = true
      if (p.on === 'point') {
        const to = pointerPoint(e)
        if (to) pts[p.index] = to
      } else if (p.handle === 'body') {
        const to = rawPoint(e)
        const st = step()
        // Snap the distance moved, so the shape keeps its own size and place on the grid.
        if (to) draft = moveDraft(p.from, snap(to[0] - p.at[0], st), snap(to[1] - p.at[1], st))
      } else {
        const to = pointerPoint(e)
        if (to) draft = dragHandle(p.from, p.handle, at(to), step())
      }
      redraw()
    }

    const onUp = (e: PointerEvent) => {
      const p = press
      if (!p || e.button !== 0) return
      press = null
      if (p.on === 'point') {
        if (p.moved) return
        // A click, not a drag: close on the green point, or mark another one.
        if (p.index === 0 && pts.length >= 3) {
          if (!sketchProblem(pts)) propose({ kind: 'lines', pts: pts.map(at) })
          else {
            // It crosses itself: close the line and keep what it encloses.
            pts.push(pts[0])
            finishLine()
          }
        }
        else if (p.index === pts.length - 1 && pts.length >= 2) finishLine()
        else place(e)
      } else if (p.moved) {
        draftPast.push(p.from)
        redraw()
      } else if (p.handle === 'body' || isCenter(p.from, p.handle)) {
        // A click inside works like a click outside, so a shape can start
        // there (a hole in the middle of a circle).
        if (commit()) place(e)
      }
    }

    const onCancel = () => {
      press = null
    }

    const onMove = (e: PointerEvent) => {
      if (phase === 'height' && shape) {
        // The top of the piece follows the mouse: aim at a standing wall
        // through the piece, facing the camera. (It used to count pixels from
        // where the mouse was before, which the kid can't see: after clicking
        // "Dar altura" up in the bar, moving down did nothing.)
        const top = heightAt(e)
        if (top !== null) {
          height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, snap(top, step()) || MIN_HEIGHT))
          redraw()
        }
        return
      }
      if (press) return drag(e, press)
      if (draft) {
        const hit = draftHit(e, draft)
        canvas.style.cursor = hit === null ? 'crosshair' : hit === 'body' ? 'move' : 'grab'
        return
      }
      if (anchor) {
        cursor = pointerPoint(e) ?? cursor
        redraw()
        return
      }
      closing = nearFirst(e)
      cursor = closing ? pts[0] : (pointerPoint(e) ?? cursor)
      canvas.style.cursor = !closing && pointAt(e, pts) >= 0 ? 'grab' : 'crosshair'
      if (pts.length) redraw()
    }

    /** One step back: a point, the half-drawn shape, the height step, a shape. */
    function undoStep() {
      press = null
      if (phase === 'height') backToSketch()
      else if (draft && draftPast.length) {
        draft = draftPast.pop()!
        redraw()
      } else if (draft || anchor) cancelShape()
      else if (pts.length) {
        pts.pop()
        if (!pts.length && empty()) plane = null
        drawHint()
        redraw()
      } else if (history.length) {
        future.push(snapshot())
        setSketch(history.pop()!)
      }
    }

    function redoStep() {
      if (phase !== 'draw' || drawing() || !future.length) return
      history.push(snapshot())
      setSketch(future.pop()!)
    }

    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const k = e.key
      const lower = k.toLowerCase()
      if (e.ctrlKey || e.metaKey) return // Ctrl+Z / Ctrl+Y come through setSketchHistory
      if (phase === 'draw' && !e.altKey && MODE_KEYS[lower]) {
        store().setSketchMode(MODE_KEYS[lower])
      } else if (k === 'Enter') {
        if (phase === 'height') finish()
        else if (draft) commit()
        else if (pts.length) finishLine()
        else if (performance.now() - closedAt < CLOSE_GRACE_MS) closedAt = 0
        else toHeight()
      } else if (k === 'Backspace' || k === 'Delete') {
        if (phase !== 'draw') return
        undoStep()
      } else if (k === 'Escape') {
        // One step back each time: the shape being drawn, the height step,
        // the whole sketch, then the tool.
        if (phase === 'height') backToSketch()
        else if (drawing()) cancelShape()
        else if (!empty()) change({ shapes: [], lines: [] })
        else store().setTool('select')
      } else return
      e.preventDefault()
      e.stopImmediatePropagation() // keep global Delete/Esc shortcuts out of it
    }

    // The bar: another kind of shape drops the one half drawn; Juntar/Furar
    // recolors it; more or fewer sides redraws the polygon; "Dar altura".
    const unsub = useStore.subscribe((s, prev) => {
      if (s.sketchMode !== prev.sketchMode) {
        // A finished shape or a line goes in; a half-drawn shape is dropped.
        if (phase !== 'draw') return
        if (pts.length > 1) finishLine()
        else if (!commit()) cancelShape()
      } else if (s.sketchOp !== prev.sketchOp) {
        drawHint()
        redraw()
      } else if (s.polygonSides !== prev.polygonSides && (anchor || draft)) redraw()
      if (s.sketchDone !== prev.sketchDone) toHeight()
    })

    canvas.addEventListener('pointerdown', onDown, { capture: true })
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey, { capture: true })
    setSketchHistory({ undo: undoStep, redo: redoStep })
    drawHint()

    return () => {
      unsub()
      canvas.removeEventListener('pointerdown', onDown, { capture: true })
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey, { capture: true })
      canvas.style.cursor = ''
      scene.remove(group)
      line.geometry.dispose()
      dots.geometry.dispose()
      first.geometry.dispose()
      fill.geometry.dispose()
      edge.geometry.dispose()
      open.geometry.dispose()
      ends.geometry.dispose()
      openMat.dispose()
      endMat.dispose()
      lineMat.dispose()
      dotMat.dispose()
      firstMat.dispose()
      fillMat.dispose()
      edgeMat.dispose()
      setSketchHistory(null)
      useStore.setState({ sketchHasShapes: false, sketchCanUndo: false, sketchCanRedo: false })
      hideReadout()
      hint(null)
      // Left while still looking from the top: tilt back to a 3D view.
      if (cameraPhi() < TOP_PHI + 0.2) orbitTo(viewPivot(), tilt)
      invalidate()
    }
  }, [scene, camera, gl, invalidate])

  return null
}
