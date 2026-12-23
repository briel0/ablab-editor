// A glued set moving as one: a stand-in object (`proxy`, never in the scene)
// with the size of the whole set. Whoever moves the proxy (handles, blocks)
// calls apply() and every piece follows.

import { Box3, Group, Matrix4, Mesh, Vector3 } from 'three'
import type { Object3D } from 'three'
import { useStore } from '../store'
import type { Vec3 } from '../store'
import { PART_GEOMETRY } from './parts'
import { boundsOf, registry } from './sceneApi'

export class Rig {
  readonly proxy = new Group()
  private readonly box = new Mesh(PART_GEOMETRY.block)
  private readonly from = new Matrix4()
  private starts: [Object3D, Matrix4][] = []
  private readonly tmp = new Matrix4()

  readonly ids: readonly string[]

  constructor(ids: readonly string[]) {
    this.ids = ids
    this.box.visible = false
    this.proxy.add(this.box)
    this.proxy.userData.baseSize = new Vector3()
    this.proxy.rotation.order = 'YXZ'
  }

  /** Puts the proxy in the middle of the pieces, turned `yaw` radians. */
  sync(yaw = 0) {
    const all = new Box3()
    for (const id of this.ids) {
      const g = registry.get(id)
      if (g) all.union(boundsOf(g))
    }
    if (all.isEmpty()) return
    const size = all.getSize(this.proxy.userData.baseSize as Vector3)
    all.getCenter(this.proxy.position)
    this.proxy.rotation.set(0, yaw, 0)
    this.proxy.scale.set(1, 1, 1)
    // The box keeps the set's size along the world axes, whatever the yaw.
    this.box.rotation.y = -yaw
    this.box.scale.copy(size)
    this.proxy.updateMatrixWorld(true)
  }

  /** Remembers where everything is; apply() moves the pieces from here. */
  record() {
    this.proxy.updateMatrix()
    this.from.copy(this.proxy.matrix).invert()
    this.starts = []
    for (const id of this.ids) {
      const g = registry.get(id)
      if (!g) continue
      g.updateMatrix()
      this.starts.push([g, g.matrix.clone()])
    }
  }

  apply() {
    this.proxy.updateMatrix()
    this.tmp.multiplyMatrices(this.proxy.matrix, this.from)
    const m = new Matrix4()
    for (const [g, start] of this.starts) m.multiplyMatrices(this.tmp, start).decompose(g.position, g.quaternion, g.scale)
  }
}

/** While ▶ runs: the rig of each glued set, by leader id. */
export const rigs = new Map<string, Rig>()

/** What an actor is on screen: the set's stand-in, or the object itself. */
export const actorObject = (id: string): Object3D | undefined => rigs.get(id)?.proxy ?? registry.get(id)

/** Writes where the pieces ended up to the store: one undo step. */
export function commitPose(ids: readonly string[], only?: Object3D) {
  const patches: Record<string, { position: Vec3; rotation: Vec3; scale: Vec3 }> = {}
  for (const id of ids) {
    const g = only ?? registry.get(id)
    if (!g) continue
    const { position: p, rotation: r, scale: s } = g
    patches[id] = { position: [p.x, p.y, p.z], rotation: [r.x, r.y, r.z], scale: [s.x, s.y, s.z] }
  }
  useStore.getState().updateMany(patches)
}
