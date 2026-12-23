import { Box3, Raycaster, Vector2, Vector3 } from 'three'
import type { Camera, Intersection, Object3D, Scene } from 'three'
import type { Vec3 } from '../store'

// Bridge between the DOM UI and the R3F scene, filled by <SceneBridge/>.
export const sceneApi = {
  camera: null as Camera | null,
  scene: null as Scene | null,
  canvas: null as HTMLCanvasElement | null,
  ground: null as Object3D | null,
  /** While the blocks run: "quando este objeto for clicado". */
  stageClick: null as ((id: string) => void) | null,
  // Set while the transform gizmo exists; `axis` is non-null when hovered/dragged.
  gizmo: null as { axis: string | null } | null,
  invalidate: () => {},
}

// id -> root Object3D of each world object, for raycasts and bounds.
export const registry = new Map<string, Object3D>()

const raycaster = new Raycaster()
const ndc = new Vector2()
const box = new Box3()
const tmpN = new Vector3()

/** True when the pointer is on the move/rotate/scale gizmo. */
export const gizmoHovered = () => !!sceneApi.gizmo?.axis

export function ndcFromClient(clientX: number, clientY: number): Vector2 | null {
  const c = sceneApi.canvas
  if (!c) return null
  const r = c.getBoundingClientRect()
  return ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
}

/** Ray from the camera through a screen point, against ground + objects (minus some). */
export function raycastWorld(point: Vector2, exclude: readonly string[] = []): Intersection | null {
  const { camera, ground } = sceneApi
  if (!camera || !ground) return null
  raycaster.setFromCamera(point, camera)
  const targets: Object3D[] = [ground]
  for (const [id, o] of registry) if (!exclude.includes(id)) targets.push(o)
  const hits = raycaster.intersectObjects(targets, true)
  return hits[0] ?? null
}

export function boundsOf(obj: Object3D): Box3 {
  return box.setFromObject(obj)
}

const snap = (v: number, step: number | null) => (step ? Math.round(v / step) * step : v)

/**
 * Where an object should rest so it sits on the surface that was hit.
 * `pivotToBottom` = position.y - bounds.min.y; `half` = half size of the bounds.
 */
export function restingPosition(
  hit: Intersection,
  pivotToBottom: number,
  half: Vector3,
  step: number | null,
): Vec3 {
  const p = hit.point
  tmpN.set(0, 1, 0)
  if (hit.face) tmpN.copy(hit.face.normal).transformDirection(hit.object.matrixWorld)
  if (tmpN.y > 0.5) {
    return [snap(p.x, step), p.y + pivotToBottom, snap(p.z, step)]
  }
  // Side or bottom face: push out along the normal, never below the ground.
  const push = Math.abs(tmpN.x) * half.x + Math.abs(tmpN.z) * half.z
  const x = p.x + tmpN.x * push
  const z = p.z + tmpN.z * push
  const y = Math.max(p.y - half.y + pivotToBottom, pivotToBottom)
  return [Math.abs(tmpN.x) > 0.5 ? x : snap(x, step), y, Math.abs(tmpN.z) > 0.5 ? z : snap(z, step)]
}
