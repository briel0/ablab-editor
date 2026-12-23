// Real size of each catalog model, read from its GLB (in world units, pack
// scale applied). In AbLab an object's position is the CENTER of its box
// (src/scene/models.ts), so resting it on the ground means y = height / 2.
import fs from 'node:fs'

const root = new URL('../../', import.meta.url)
const catalog = JSON.parse(fs.readFileSync(new URL('src/catalog/catalog.json', root)))

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
// Column-major 4x4, as glTF stores it.
const multiply = (a, b) => identity.map((_, i) => [0, 1, 2, 3].reduce((n, k) => n + a[k * 4 + (i % 4)] * b[(i - (i % 4)) + k], 0))
function localMatrix(node) {
  if (node.matrix) return node.matrix
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1]
  const [sx, sy, sz] = node.scale ?? [1, 1, 1]
  const [tx, ty, tz] = node.translation ?? [0, 0, 0]
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}

function boxOf(file) {
  const buf = fs.readFileSync(file)
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString())
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const walk = (i, parent) => {
    const node = gltf.nodes[i]
    const m = multiply(parent, localMatrix(node))
    for (const p of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
      const a = gltf.accessors[p.attributes.POSITION]
      for (let c = 0; c < 8; c++) {
        const v = [0, 1, 2].map((k) => (c & (1 << k) ? a.max[k] : a.min[k]))
        for (let k = 0; k < 3; k++) {
          const n = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]
          min[k] = Math.min(min[k], n)
          max[k] = Math.max(max[k], n)
        }
      }
    }
    for (const child of node.children ?? []) walk(child, m)
  }
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) walk(i, identity)
  return min.map((n, k) => max[k] - n)
}

export const SIZES = Object.fromEntries(
  catalog.models.map((m) => [m.id, boxOf(new URL('public' + m.url, root)).map((n) => Math.round(n * m.scale * 100) / 100)]),
)
