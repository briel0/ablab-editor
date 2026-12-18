import { useStore } from '../store'
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { Spherical, Vector2, Vector3 } from 'three'
import { ndcFromClient, raycastWorld } from './sceneApi'
import { focusSelected } from '../actions'
import { HOME_POSITION, HOME_TARGET, resetView, stopCameraAnim } from './cameraViews'
import { Raycaster } from 'three'

// Roblox Studio-style fly camera.
// Right drag: orbit around what's at the screen center (like Tinkercad).
// Middle drag: pan. WASD/QE: fly.
// Wheel: zoom toward cursor. F: focus.
// Renders only on demand: the key loop runs only while a key is held.
const SPEED = 24
const LOOK = 0.004
export const FOV_DEG = 70
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e'])

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)

export function StudioCamera() {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    const el = gl.domElement
    camera.rotation.order = 'YXZ'
    camera.position.copy(HOME_POSITION)
    camera.lookAt(HOME_TARGET)
    let drag: 'orbit' | 'pan' | null = null
    const pivot = new Vector3(), offset = new Vector3(), sph = new Spherical()
    const screenCenter = new Vector2(0, 0)
    const held = new Set<string>()
    let raf = 0
    let last = 0
    const fwd = new Vector3(), right = new Vector3(), up = new Vector3(0, 1, 0), camUp = new Vector3()
    const ray = new Raycaster()


    const tick = (t: number) => {
      const dt = Math.min((t - (last || t)) / 1000, 0.05)
      last = t
      camera.getWorldDirection(fwd)
      right.crossVectors(fwd, up).normalize()
      const v = SPEED * dt
      if (held.has('w')) camera.position.addScaledVector(fwd, v)
      if (held.has('s')) camera.position.addScaledVector(fwd, -v)
      if (held.has('d')) camera.position.addScaledVector(right, v)
      if (held.has('a')) camera.position.addScaledVector(right, -v)
      if (held.has('e')) camera.position.y += v
      if (held.has('q')) camera.position.y -= v
      invalidate()
      raf = held.size ? requestAnimationFrame(tick) : 0
      if (!raf) last = 0
    }

    const onKeyDown = (e: KeyboardEvent) => {
      // While blocks run, the keyboard belongs to them (the mouse still moves the camera).
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey || useStore.getState().running) return
      // The painting workshop covers the world: don't fly around behind it.
      if (useStore.getState().mode === 'paint' && useStore.getState().selectedId) return
      const k = e.key.toLowerCase()
      if (k === 'f') return focusSelected()
      if (k === 'h') return resetView()
      if (!MOVE_KEYS.has(k)) return
      stopCameraAnim()
      held.add(k)
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const onKeyUp = (e: KeyboardEvent) => held.delete(e.key.toLowerCase())
    const onBlur = () => held.clear()

    // World units per screen pixel at the distance of what we are looking at,
    // so panning keeps the ground "glued" to the cursor.
    const panScale = () => {
      camera.getWorldDirection(fwd)
      const d = fwd.y < -0.05 ? camera.position.y / -fwd.y : 30
      const h = el.clientHeight || 600
      return (2 * Math.min(Math.max(d, 2), 300) * Math.tan((FOV_DEG * Math.PI) / 360)) / h
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 1 || e.button === 2) stopCameraAnim() // the child takes over
      if (e.button === 2) {
        drag = 'orbit'
        // Pivot on whatever is at the screen center, or a point ahead of us.
        const hit = raycastWorld(screenCenter)
        camera.getWorldDirection(fwd)
        if (hit) pivot.copy(hit.point)
        else pivot.copy(camera.position).addScaledVector(fwd, 20)
      }
      else if (e.button === 1) {
        e.preventDefault() // no browser autoscroll on middle click
        drag = 'pan'
      } else return
      el.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (drag === 'orbit') {
        offset.copy(camera.position).sub(pivot)
        sph.setFromVector3(offset)
        sph.theta -= e.movementX * LOOK * 1.5
        sph.phi = Math.max(0.05, Math.min(1.55, sph.phi - e.movementY * LOOK * 1.5))
        camera.position.copy(pivot).add(offset.setFromSpherical(sph))
        camera.lookAt(pivot)
        invalidate()
      } else if (drag === 'pan') {
        const k = panScale()
        right.setFromMatrixColumn(camera.matrixWorld, 0)
        camUp.setFromMatrixColumn(camera.matrixWorld, 1)
        camera.position.addScaledVector(right, -e.movementX * k).addScaledVector(camUp, e.movementY * k)
        invalidate()
      }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (!drag || (e.button !== 2 && e.button !== 1)) return
      drag = null
      el.releasePointerCapture(e.pointerId)
    }
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
    }
    const onContextMenu = (e: Event) => e.preventDefault()
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      stopCameraAnim()
      const p = ndcFromClient(e.clientX, e.clientY)
      if (!p) return
      ray.setFromCamera(p, camera)
      camera.position.addScaledVector(ray.ray.direction, -Math.sign(e.deltaY) * 3)
      invalidate()
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('mousedown', onMouseDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('contextmenu', onContextMenu)
    el.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    // First frame may already be drawn with the default camera: redraw next tick.
    const first = requestAnimationFrame(() => invalidate())
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('mousedown', onMouseDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('contextmenu', onContextMenu)
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [camera, gl, invalidate])

  return null
}
