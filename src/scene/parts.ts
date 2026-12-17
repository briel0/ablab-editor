import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  MeshLambertMaterial,
  SphereGeometry,
} from 'three'
import type { PartShape, Vec3 } from '../store'
import { t } from '../i18n'

// One shared unit-size geometry per shape (performance rule 4).
function wedge(): BufferGeometry {
  const A = [-0.5, -0.5, 0.5], B = [0.5, -0.5, 0.5], C = [0.5, -0.5, -0.5]
  const D = [-0.5, -0.5, -0.5], E = [-0.5, 0.5, -0.5], F = [0.5, 0.5, -0.5]
  const tris = [A, D, C, A, C, B, D, E, F, D, F, C, A, B, F, A, F, E, A, E, D, B, C, F]
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(tris.flat(), 3))
  g.computeVertexNormals()
  return g
}

export const PART_GEOMETRY: Record<PartShape, BufferGeometry> = {
  block: new BoxGeometry(1, 1, 1),
  sphere: new SphereGeometry(0.5, 16, 12),
  cylinder: new CylinderGeometry(0.5, 0.5, 1, 16),
  wedge: wedge(),
}

export const PART_DEFAULT_SCALE: Record<PartShape, Vec3> = {
  block: [4, 1, 2],
  sphere: [2, 2, 2],
  cylinder: [2, 2, 2],
  wedge: [4, 2, 2],
}

export const PART_LABEL: Record<PartShape, string> = {
  get block() { return t('Bloco') },
  get sphere() { return t('Esfera') },
  get cylinder() { return t('Cilindro') },
  get wedge() { return t('Cunha') },
}

export const PALETTE = [
  '#a3a2a5', '#f2f3f3', '#1b2a35', '#c4281c', '#da8541', '#f5cd30',
  '#4b974b', '#0d69ac', '#6e99ca', '#b480d5', '#ff98dc', '#7c5c46',
]

const materials = new Map<string, MeshLambertMaterial>()
export function materialFor(color: string): MeshLambertMaterial {
  let m = materials.get(color)
  if (!m) {
    // polygonOffset: keeps the edge lines of the "Com arestas" view crisp.
    m = new MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    materials.set(color, m)
  }
  return m
}
