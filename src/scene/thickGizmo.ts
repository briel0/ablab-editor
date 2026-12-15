import { BoxGeometry, CylinderGeometry, Matrix4, TorusGeometry } from 'three'
import type { BufferGeometry, Mesh, Object3D } from 'three'

// three's TransformControls draws its shafts and rings 0.0075 thick: hard to
// see and to grab for kids. We swap in thicker geometry once per gizmo.
//
// The gizmo bakes each handle's position/rotation/scale into a clone of a
// base geometry (keeping the base's `parameters`). So we rebuild the original
// base, solve the baked matrix from matching vertices, and apply it to a
// thicker base.
const SHAFT = 0.022
const RING = 0.02

type Params = Record<string, number>
type Pair = [base: BufferGeometry, thick: BufferGeometry]

function pairFor(g: BufferGeometry): Pair | null {
  const p = (g as unknown as { parameters?: Params }).parameters
  if (!p) return null
  if (g.type === 'CylinderGeometry' && p.radiusTop === 0.0075) {
    const h = p.height
    return [
      new CylinderGeometry(0.0075, 0.0075, h, p.radialSegments).translate(0, h / 2, 0),
      new CylinderGeometry(SHAFT, SHAFT, h, 8).translate(0, h / 2, 0),
    ]
  }
  if (g.type === 'CylinderGeometry' && p.radiusTop === 0 && p.radiusBottom === 0.04) {
    return [
      new CylinderGeometry(0, 0.04, 0.1, 12).translate(0, 0.05, 0),
      new CylinderGeometry(0, 0.065, 0.16, 12).translate(0, 0.08, 0),
    ]
  }
  if (g.type === 'TorusGeometry' && p.tube === 0.0075) {
    const ring = (tube: number, radial: number) =>
      new TorusGeometry(p.radius, tube, radial, p.tubularSegments, p.arc).rotateY(Math.PI / 2).rotateX(Math.PI / 2)
    return [ring(0.0075, p.radialSegments), ring(RING, 6)]
  }
  if (g.type === 'BoxGeometry' && p.width === 0.08) {
    return [new BoxGeometry(0.08, 0.08, 0.08).translate(0, 0.04, 0), new BoxGeometry(0.13, 0.13, 0.13).translate(0, 0.04, 0)]
  }
  return null
}

// Solve M with baked = M * base from 4 non-coplanar vertex correspondences.
function bakedMatrix(base: BufferGeometry, baked: BufferGeometry): Matrix4 | null {
  const a = base.attributes.position, b = baked.attributes.position
  if (a.count !== b.count) return null
  const n = a.count
  const A = new Matrix4(), B = new Matrix4()
  for (let i1 = 1; i1 < n; i1++) {
    for (const [i2, i3] of [[Math.floor(n / 3), Math.floor((2 * n) / 3)], [Math.floor(n / 2), n - 1], [2, Math.floor(n / 4)]]) {
      const idx = [0, i1, i2, i3]
      const col = (attr: typeof a, k: number) => [attr.getX(idx[k]), attr.getY(idx[k]), attr.getZ(idx[k])]
      const [a0, a1, a2, a3] = [0, 1, 2, 3].map((k) => col(a, k))
      const [b0, b1, b2, b3] = [0, 1, 2, 3].map((k) => col(b, k))
      A.set(a0[0], a1[0], a2[0], a3[0], a0[1], a1[1], a2[1], a3[1], a0[2], a1[2], a2[2], a3[2], 1, 1, 1, 1)
      if (Math.abs(A.determinant()) < 1e-9) continue
      B.set(b0[0], b1[0], b2[0], b3[0], b0[1], b1[1], b2[1], b3[1], b0[2], b1[2], b2[2], b3[2], 1, 1, 1, 1)
      return B.multiply(A.invert())
    }
    if (i1 > 8) break
  }
  return null
}

export function thickenGizmo(helper: Object3D | undefined) {
  if (!helper || helper.userData.thick) return
  helper.userData.thick = true
  helper.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    const pair = pairFor(m.geometry)
    if (!pair) return
    const M = bakedMatrix(pair[0], m.geometry)
    pair[0].dispose()
    if (!M) return pair[1].dispose()
    m.geometry.dispose()
    m.geometry = pair[1].applyMatrix4(M)
  })
}

// Studio only has the three axis rings. Drop the free "trackball" (XYZE)
// and view-axis ring (E): they rotate on every axis at once and confuse kids.
export function simplifyGizmo(helper: Object3D | undefined) {
  const g = helper?.children.find((c) => c.type === 'TransformControlsGizmo') as
    | (Object3D & { gizmo: Record<string, Object3D>; picker: Record<string, Object3D> })
    | undefined
  if (!g) return
  for (const group of [g.gizmo.rotate, g.picker.rotate]) {
    for (const c of [...group.children]) if (c.name === 'XYZE' || c.name === 'E') group.remove(c)
  }
}
