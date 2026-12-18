import { Box3, Group, Mesh, MeshLambertMaterial, Vector3 } from 'three'
import type { Material, MeshStandardMaterial, Object3D, Texture } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { MODEL_BY_ID } from '../catalog/catalog'
import { mergeParts } from './mergeParts'

// Catalog models load on demand, once each. Every placed copy is a clone that
// shares geometry and materials with the cached original (performance rule 4).
// PBR materials are swapped for Lambert, which is far cheaper on weak GPUs.

const loader = new GLTFLoader()
const cache = new Map<string, Promise<Object3D>>()

// Kenney packs paint every model with one small texture per pack. The import
// script names it "<pack>/<image>", so all models of a pack share one GPU copy
// instead of one per model type.
const sharedTextures = new Map<string, Texture>()
function shared(t: Texture | null): Texture | null {
  if (!t || !t.name.includes('/')) return t
  const kept = sharedTextures.get(t.name)
  if (kept) {
    ;(t.source.data as { close?: () => void } | null)?.close?.() // ImageBitmap never uploaded
    return kept
  }
  sharedTextures.set(t.name, t)
  return t
}

function toLambert(m: Material): Material {
  const s = m as MeshStandardMaterial
  if (!s.isMeshStandardMaterial) return m
  const l = new MeshLambertMaterial({
    color: s.color,
    map: shared(s.map),
    transparent: s.transparent,
    opacity: s.opacity,
    side: s.side,
    vertexColors: s.vertexColors,
    polygonOffset: true, // edge lines stay crisp ("Com arestas" view)
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  l.name = s.name
  return l
}

async function loadPrepared(id: string): Promise<Object3D> {
  const info = MODEL_BY_ID.get(id)
  if (!info) throw new Error(`unknown model ${id}`)
  const gltf = await loader.loadAsync(info.url)
  const raw = gltf.scene
  const swapped = new Map<Material, Material>()
  raw.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const next = mats.map((m) => {
      let l = swapped.get(m)
      if (!l) swapped.set(m, (l = toLambert(m)))
      return l
    })
    mesh.material = Array.isArray(mesh.material) ? next : next[0]
  })
  // Normalize: pack scale applied, pivot at the center of the bounding box,
  // so models behave exactly like parts (handles, resizing, resting).
  raw.scale.setScalar(info.scale)
  raw.updateMatrixWorld(true)
  const center = new Box3().setFromObject(raw).getCenter(new Vector3())
  raw.position.sub(center)
  const wrapper = new Group()
  wrapper.add(raw)
  mergeParts(wrapper)
  return wrapper
}

/** A fresh copy of a catalog model, sharing GPU resources with the others. */
export async function instantiateModel(id: string): Promise<Object3D> {
  let p = cache.get(id)
  if (!p) {
    p = loadPrepared(id)
    cache.set(id, p)
    p.catch(() => cache.delete(id))
  }
  return cloneSkinned(await p)
}
