import { BufferAttribute, Group, Mesh, Vector3 } from 'three'
import type { BufferGeometry, Material, MeshLambertMaterial, Object3D, Texture } from 'three'
import type { SceneObject } from '../store'
import { instantiateModel } from '../scene/models'
import { materialFor, PART_GEOMETRY } from '../scene/parts'
import { profileOf, sketchGeometry } from '../scene/sketchGeometry'
import type { Paint } from './paints'

// Puts an object's skin on its meshes. The geometry and material of the
// unpainted copies stay shared and untouched.

/**
 * The object's meshes, unscaled, at the origin. `scale` only matters for
 * rounded drawn shapes, whose outline depends on the proportions.
 */
export async function baseObject(o: SceneObject, scale: readonly number[]): Promise<Object3D> {
  const root = new Group()
  if (o.kind === 'model') root.add(await instantiateModel(o.modelId!))
  else {
    const geometry = o.shape === 'sketch'
      ? sketchGeometry(profileOf(o)!, o.round ?? 0, scale[0] / scale[2])
      : PART_GEOMETRY[o.shape!]
    root.add(new Mesh(geometry, materialFor(o.color)))
  }
  return root
}

export function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = []
  root.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh)
  })
  return meshes
}

/** Which skin a skinned material draws. */
const skins = new WeakMap<Material, Texture>()
const variants = new WeakMap<Texture, Map<Material, MeshLambertMaterial>>()

/**
 * `material` with the skin that `painted` draws, if it draws one: a block that
 * changes the color of a painted object tints under the paint.
 */
export function keepSkin(material: MeshLambertMaterial, painted: Material): MeshLambertMaterial {
  const skin = skins.get(painted)
  if (!skin) return material
  let map = variants.get(skin)
  if (!map) variants.set(skin, (map = new Map()))
  let out = map.get(material)
  if (!out) map.set(material, (out = withSkin(material, skin)))
  return out
}

/** A copy of `base` that draws the skin on top of its own color. */
function withSkin(base: MeshLambertMaterial, skin: Texture): MeshLambertMaterial {
  const m = base.clone()
  m.onBeforeCompile = (shader) => {
    shader.uniforms.skin = { value: skin }
    shader.vertexShader = 'attribute vec2 skinUv;\nvarying vec2 vSkinUv;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvSkinUv = skinUv;')
    shader.fragmentShader = 'uniform sampler2D skin;\nvarying vec2 vSkinUv;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nvec4 paint = texture2D(skin, vSkinUv);\ndiffuseColor.rgb = mix(diffuseColor.rgb, paint.rgb, paint.a);',
    )
  }
  m.customProgramCacheKey = () => 'skin'
  skins.set(m, skin)
  return m
}

/**
 * The triangles of `root` at the size `scale`, 9 numbers each, and where each
 * mesh's vertices are among them. Call before the meshes are dressed.
 */
export function soupOf(root: Object3D, scale: readonly number[]) {
  root.scale.set(scale[0], scale[1], scale[2])
  root.updateMatrixWorld(true)
  const positions: number[] = []
  const v = new Vector3()
  const ranges = meshesOf(root).map((m) => {
    const { index, attributes } = m.geometry
    const count = index ? index.count : attributes.position.count
    const from = positions.length / 3
    for (let i = 0; i < count; i++)
      positions.push(...v.fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld).toArray())
    return [from, count]
  })
  root.scale.set(1, 1, 1)
  root.updateMatrixWorld(true)
  return { positions, ranges }
}

export const uvsOf = (uv: Float32Array, ranges: number[][]) =>
  ranges.map(([from, count]) => uv.slice(from * 2, (from + count) * 2))

/**
 * Gives a loaded paint its skin coordinates. False = the object is not the one
 * it was painted on (the catalog model changed).
 */
export async function layOut(root: Object3D, paint: Paint): Promise<boolean> {
  if (paint.uvs) return true
  const { positions, ranges } = soupOf(root, paint.layoutScale)
  if (positions.length / 9 !== paint.triangles) return false
  const { buildAtlas } = await import('./atlas') // only painted worlds need it
  paint.uvs ??= uvsOf(buildAtlas(positions).uv, ranges)
  return true
}

/** A geometry with one vertex per triangle corner, plus the skin coordinates. */
export function skinGeometry(source: BufferGeometry, uv: Float32Array): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone()
  g.userData = source.userData // "Com arestas" reads its edge lines from here
  g.setAttribute('skinUv', new BufferAttribute(uv, 2))
  return g
}

export function dress(root: Object3D, paint: Paint) {
  const uvs = paint.uvs!
  meshesOf(root).forEach((mesh, i) => {
    mesh.geometry = paint.geometries[i] ??= skinGeometry(mesh.geometry, uvs[i])
    const base = mesh.material as MeshLambertMaterial
    let material = paint.materials.get(base)
    if (!material) paint.materials.set(base, (material = withSkin(base, paint.texture)))
    mesh.material = material
  })
}
