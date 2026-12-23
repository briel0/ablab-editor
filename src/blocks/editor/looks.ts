// What the blocks change besides position: size, color, balloons and the
// camera. Like Stage, all of it lives outside the store and is undone by ■.

import { Box3, Color, Quaternion, Vector3 } from 'three'
import type { Material, Mesh, MeshLambertMaterial, Object3D, Scene } from 'three'
import { boundsOf, sceneApi } from '../../scene/sceneApi'
import { actorObject } from '../../scene/rig'
import { keepSkin } from '../../paint/skin'
import { materialFor } from '../../scene/parts'

const box = new Box3()
const v = new Vector3()

/** Size as % of the editor's; the bottom stays where it is. */
export function resize(g: Object3D, base: [number, number, number], pct: number) {
  g.updateMatrixWorld()
  const below = g.position.y - box.setFromObject(g).min.y
  const ratio = (base[0] * pct) / 100 / g.scale.x
  g.scale.set((base[0] * pct) / 100, (base[1] * pct) / 100, (base[2] * pct) / 100)
  if (Number.isFinite(below)) g.position.y += below * (ratio - 1)
}

// One tinted copy per model material and color (only colors the blocks use,
// so this stays small); parts use the same cache as the editor.
const tints = new Map<string, Material>()

export function tint(g: Object3D, part: boolean, color: string) {
  g.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh || (m.material as Material).visible === false) return
    const original = (m.userData.original ??= m.material) as MeshLambertMaterial
    if (part) return void (m.material = keepSkin(materialFor(color), original))
    const key = original.uuid + color
    let t = tints.get(key)
    if (!t) {
      const copy = original.clone()
      copy.color = new Color(color)
      copy.vertexColors = false // merged models: the whole object takes the color
      tints.set(key, (t = copy))
    }
    m.material = keepSkin(t as MeshLambertMaterial, original)
  })
}

export function untint(g: Object3D) {
  g.traverse((o) => {
    const m = o as Mesh
    if (!m.userData.original) return
    m.material = m.userData.original as Material
    delete m.userData.original
  })
}

// ---- balloons: plain DOM, placed on every rendered frame ----

const balloons = new Map<string, HTMLDivElement>()
let layer: HTMLDivElement | null = null

function place() {
  const { camera, canvas } = sceneApi
  if (!camera || !canvas) return
  for (const [id, el] of balloons) {
    const g = actorObject(id)
    if (!g || !g.visible) {
      el.hidden = true
      continue
    }
    const b = boundsOf(g)
    v.set((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2).project(camera)
    el.hidden = v.z > 1
    el.style.left = `${((v.x + 1) / 2) * canvas.clientWidth}px`
    el.style.top = `${((1 - v.y) / 2) * canvas.clientHeight}px`
  }
}

export function say(id: string, text: string, think: boolean) {
  let el = balloons.get(id)
  if (!text) {
    el?.remove()
    balloons.delete(id)
    return
  }
  if (!el) {
    el = document.createElement('div')
    layer?.appendChild(el)
    balloons.set(id, el)
  }
  el.className = think ? 'bubble think' : 'bubble'
  el.textContent = text
}

// ---- camera ----

let followed: string | null = null
let saved: { position: Vector3; quaternion: Quaternion } | null = null
const last = new Vector3()
let lastYaw = 0
const offset = new Vector3()
const UP = new Vector3(0, 1, 0)

/** Starts behind the object; then moves and turns with it (the mouse still orbits and zooms). */
export function follow(id: string | null) {
  const cam = sceneApi.camera
  const g = id ? actorObject(id) : null
  if (!g || !cam) return void (followed = null)
  if (followed === id) return
  followed = id
  saved ??= { position: cam.position.clone(), quaternion: cam.quaternion.clone() }
  const size = boundsOf(g).getSize(v)
  const dist = Math.max(8, Math.max(size.x, size.y, size.z) * 3)
  last.copy(g.position)
  lastYaw = g.rotation.y
  cam.position.set(g.position.x - Math.sin(lastYaw) * dist, g.position.y + dist * 0.45, g.position.z - Math.cos(lastYaw) * dist)
  cam.lookAt(g.position)
}

/** Once per step. true = the camera moved. */
export function track(): boolean {
  const cam = sceneApi.camera
  const g = followed ? actorObject(followed) : null
  if (!g || !cam) return false
  const turn = g.rotation.y - lastYaw
  if (!turn && g.position.equals(last)) return false
  offset.copy(cam.position).sub(last).applyAxisAngle(UP, turn)
  cam.position.copy(g.position).add(offset)
  cam.rotateOnWorldAxis(UP, turn)
  last.copy(g.position)
  lastYaw = g.rotation.y
  return true
}

export function begin() {
  const parent = sceneApi.canvas?.closest('.viewport-inner')
  if (parent && !layer) {
    layer = document.createElement('div')
    layer.className = 'bubbles'
    parent.appendChild(layer)
  }
  if (sceneApi.scene) (sceneApi.scene as Scene).onBeforeRender = place
}

export function reset() {
  for (const el of balloons.values()) el.remove()
  balloons.clear()
  followed = null
  if (saved && sceneApi.camera) {
    sceneApi.camera.position.copy(saved.position)
    sceneApi.camera.quaternion.copy(saved.quaternion)
  }
  saved = null
}
