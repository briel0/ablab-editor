import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { ndcFromClient } from './sceneApi'
import { focusSelected } from '../actions'
import { Raycaster } from 'three'

// Roblox Studio-style fly camera.
// Right drag: look around. WASD/QE: fly. Wheel: zoom toward cursor. F: focus.
// Renders only on demand: the key loop runs only while a key is held.
const SPEED = 24
const LOOK = 0.004
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e'])

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)

export function StudioCamera() {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    const el = gl.domElement
    camera.rotation.order = 'YXZ'
    camera.position.set(10, 8, 10)
    camera.lookAt(0, 0, 0)
    let yaw = camera.rotation.y
    let pitch = camera.rotation.x
    let looking = false
    const held = new Set<string>()
    let raf = 0
    let last = 0
    const fwd = new Vector3(), right = new Vector3(), up = new Vector3(0, 1, 0)
    const ray = new Raycaster()

    const apply = () => {
      camera.rotation.set(pitch, yaw, 0)
      invalidate()
    }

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
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'f') return focusSelected()
      if (!MOVE_KEYS.has(k)) return
      held.add(k)
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const onKeyUp = (e: KeyboardEvent) => held.delete(e.key.toLowerCase())
    const onBlur = () => held.clear()

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 2) return
      looking = true
      el.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!looking) return
      yaw -= e.movementX * LOOK
      pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * LOOK))
      apply()
    }
    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 2) return
      looking = false
      el.releasePointerCapture(e.pointerId)
    }
    const onContextMenu = (e: Event) => e.preventDefault()
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = ndcFromClient(e.clientX, e.clientY)
      if (!p) return
      ray.setFromCamera(p, camera)
      camera.position.addScaledVector(ray.ray.direction, -Math.sign(e.deltaY) * 3)
      invalidate()
    }

    el.addEventListener('pointerdown', onPointerDown)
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
