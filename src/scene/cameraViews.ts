import { MathUtils, Spherical, Vector2, Vector3 } from 'three'
import { raycastWorld, sceneApi } from './sceneApi'

// Short camera animations (top view for the draw tool, and back). Runs a rAF
// loop only while animating (~1/3 s), then the canvas goes back to on-demand.

/** Top view: same floor as the orbit clamp, so orbit/WASD never jump. */
export const TOP_PHI = 0.05
const DURATION_MS = 350
const QUARTER = Math.PI / 2

let raf = 0

export function stopCameraAnim() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}

/** What's at the screen center, or a point on the ground ahead. */
export function viewPivot(out = new Vector3()): Vector3 {
  const cam = sceneApi.camera
  if (!cam) return out.set(0, 0, 0)
  const hit = raycastWorld(new Vector2(0, 0))
  if (hit) return out.copy(hit.point)
  const dir = cam.getWorldDirection(new Vector3())
  const t = dir.y < -0.05 ? Math.min(-cam.position.y / dir.y, 200) : 20
  return out.copy(cam.position).addScaledVector(dir, t)
}

/** Current tilt as an orbit angle: 0 = looking straight down. */
export function cameraPhi(): number {
  const cam = sceneApi.camera
  if (!cam) return 1
  const dir = cam.getWorldDirection(new Vector3())
  return Math.acos(MathUtils.clamp(-dir.y, -1, 1))
}

/**
 * Smoothly orbits the camera to tilt `phi` looking at `target`, keeping the
 * distance. `snapHeading` turns it to the nearest 90° so the grid lines up
 * with the screen (top view).
 */
export function orbitTo(target: Vector3, phi: number, snapHeading = false) {
  const cam = sceneApi.camera
  if (!cam) return
  stopCameraAnim()
  const t0 = viewPivot()
  const t1 = target.clone()
  const radius = MathUtils.clamp(cam.position.distanceTo(t0), 6, 120)
  // Heading from the view direction (the offset's own angle is unstable near vertical).
  const dir = cam.getWorldDirection(new Vector3())
  const theta0 = Math.atan2(-dir.x, -dir.z)
  let theta1 = snapHeading ? Math.round(theta0 / QUARTER) * QUARTER : theta0
  theta1 = theta0 + Math.atan2(Math.sin(theta1 - theta0), Math.cos(theta1 - theta0))
  const phi0 = Math.max(TOP_PHI, cameraPhi())
  const r0 = cam.position.distanceTo(t0)

  const sph = new Spherical()
  const look = new Vector3()
  const start = performance.now()
  const step = (now: number) => {
    const k = Math.min((now - start) / DURATION_MS, 1)
    const e = k * k * (3 - 2 * k) // smoothstep
    look.lerpVectors(t0, t1, e)
    sph.set(MathUtils.lerp(r0, radius, e), MathUtils.lerp(phi0, phi, e), MathUtils.lerp(theta0, theta1, e))
    cam.position.setFromSpherical(sph).add(look)
    cam.lookAt(look)
    sceneApi.invalidate()
    raf = k < 1 ? requestAnimationFrame(step) : 0
  }
  raf = requestAnimationFrame(step)
}

/** Where the camera starts (and where "Reposicionar" brings it back). */
export const HOME_POSITION = new Vector3(10, 8, 10)
export const HOME_TARGET = new Vector3(0, 0, 0)

/** Smoothly flies the camera back to the starting view. */
export function resetView() {
  const cam = sceneApi.camera
  if (!cam) return
  stopCameraAnim()
  const p0 = cam.position.clone()
  const t0 = viewPivot()
  const look = new Vector3()
  const start = performance.now()
  const step = (now: number) => {
    const k = Math.min((now - start) / DURATION_MS, 1)
    const e = k * k * (3 - 2 * k)
    cam.position.lerpVectors(p0, HOME_POSITION, e)
    cam.lookAt(look.lerpVectors(t0, HOME_TARGET, e))
    sceneApi.invalidate()
    raf = k < 1 ? requestAnimationFrame(step) : 0
  }
  raf = requestAnimationFrame(step)
}

export const viewTop = () => orbitTo(viewPivot(), TOP_PHI, true)
