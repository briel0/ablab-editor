// Dev prototype of the painting workshop (see CLAUDE.md, "Pintura"): brush,
// eraser and mirror on a few pieces, with timings. Open /tools/paint.html.
import {
  BufferAttribute, Color, DataTexture, DirectionalLight, Group, HemisphereLight, LineBasicMaterial,
  LineSegments, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial,
  PerspectiveCamera, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three'
import type { Intersection, Object3D } from 'three'
import { buildAtlas } from '../src/paint/atlas'
import type { Atlas } from '../src/paint/atlas'
import { dab } from '../src/paint/brush'
import type { RGB } from '../src/paint/brush'
import { instantiateModel } from '../src/scene/models'
import { materialFor, PALETTE, PART_GEOMETRY } from '../src/scene/parts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const part = (shape: keyof typeof PART_GEOMETRY, scale: [number, number, number], color: string) => async () => {
  const m = new Mesh(PART_GEOMETRY[shape], materialFor(color))
  m.scale.set(...scale)
  return m as Object3D
}
const model = (id: string) => () => instantiateModel(id)
const PIECES: Record<string, () => Promise<Object3D>> = {
  Bloco: part('block', [2, 2, 2], '#f2f3f3'),
  Esfera: part('sphere', [2, 2, 2], '#f5cd30'),
  Cilindro: part('cylinder', [2, 2, 2], '#6e99ca'),
  'Parede 20 m': part('block', [20, 6, 1], '#a3a2a5'),
  Elefante: model('elefante'),
  Cachorro: model('cachorro'),
  Carro: model('carro'),
  Ambulância: model('ambulancia'),
  'Casa grande': model('casa-4'),
}

const renderer = new WebGLRenderer({ canvas: document.body.appendChild(document.createElement('canvas')) })
renderer.setPixelRatio(Math.min(1.5, Math.max(1, devicePixelRatio)))
const scene = new Scene()
scene.background = new Color('#2b2d33')
scene.add(new HemisphereLight('#ffffff', '#7a8a6a', 2.2))
const sun = new DirectionalLight('#ffffff', 1.2)
sun.position.set(20, 40, 10)
scene.add(sun)
const camera = new PerspectiveCamera(35, 1, 0.05, 500)

let queued = false
let renders: number[] = []
function render() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => {
    queued = false
    const start = performance.now()
    renderer.render(scene, camera)
    renders.push(performance.now() - start)
  })
}

// The piece and its skin.
let root: Group | null = null
let atlas: Atlas
let pixels: Uint8Array
let skin: DataTexture
let meshes: Mesh[] = []
let radiusOfPiece = 1
let buildMs = 0
let dabs: number[] = []

/** A copy of `base` that draws the skin on top of its own color. */
function withSkin(base: MeshLambertMaterial): MeshLambertMaterial {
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
  return m
}

let asked = 0
async function open(name: string) {
  const mine = ++asked
  const object = await PIECES[name]()
  if (mine !== asked) return // another piece was chosen while this one loaded
  if (root) {
    scene.remove(root)
    meshes.forEach((m) => { m.geometry.dispose(); (m.material as MeshLambertMaterial).dispose() })
    skin.dispose()
  }
  root = new Group()
  root.add(object)
  scene.add(root)
  root.updateMatrixWorld(true)

  const start = performance.now()
  meshes = []
  root.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh) })
  const positions: number[] = []
  const v = new Vector3()
  const ranges = meshes.map((m) => {
    m.geometry = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    const p = m.geometry.attributes.position
    const from = positions.length / 3
    for (let i = 0; i < p.count; i++) positions.push(...v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray())
    return [from, p.count]
  })
  atlas = buildAtlas(positions)
  pixels = new Uint8Array(atlas.size * atlas.size * 4)
  skin = new DataTexture(pixels, atlas.size, atlas.size)
  skin.colorSpace = SRGBColorSpace
  skin.magFilter = LinearFilter
  // ?nomip compares the cost of rebuilding mipmaps on every stroke frame.
  const mip = !location.search.includes('nomip')
  skin.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter
  skin.generateMipmaps = mip
  skin.needsUpdate = true
  meshes.forEach((m, i) => {
    const [from, count] = ranges[i]
    m.geometry.setAttribute('skinUv', new BufferAttribute(atlas.uv.slice(from * 2, (from + count) * 2), 2))
    m.material = withSkin(m.material as MeshLambertMaterial)
  })
  buildMs = performance.now() - start

  let r = 0
  for (let i = 0; i < positions.length; i += 3) r = Math.max(r, Math.hypot(positions[i], positions[i + 1], positions[i + 2]))
  radiusOfPiece = r
  distance = r * 4.2
  dabs = []
  updateMirrorLine(positions)
  view(0.6, 0.4)
  info()
}

// Camera: orbit around the middle of the piece.
let yaw = 0, pitch = 0, distance = 8
function view(y: number, p: number) {
  yaw = y
  pitch = Math.min(1.55, Math.max(-1.55, p))
  camera.position.set(
    Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance,
  )
  camera.lookAt(0, 0, 0)
  render()
}

// Painting.
let color = '#c4281c', erasing = false, mirror = false
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const brushRadius = () => (radiusOfPiece * Number($<HTMLInputElement>('size').value)) / 200

const ray = new Raycaster()
const pointer = new Vector2()
function hit(x: number, y: number): Intersection | undefined {
  const c = renderer.domElement
  pointer.set((x / c.clientWidth) * 2 - 1, -(y / c.clientHeight) * 2 + 1)
  ray.setFromCamera(pointer, camera)
  return ray.intersectObjects(meshes, false)[0]
}

/** Where the stroke was last, in 3D. */
let last: number[] | null = null
function paintAt(x: number, y: number) {
  const start = performance.now() // finding the point counts too
  const h = hit(x, y)
  if (!h?.face) {
    last = null
    return
  }
  const p = h.point.toArray()
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).toArray()
  const c = erasing ? null : rgb(color)
  // Joined to the last point, unless the mouse jumped to another surface.
  const r = brushRadius()
  const near = last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < Math.max(r * 3, radiusOfPiece * 0.1)
  const from = near ? last! : p
  dab(atlas, pixels, p, n, r, c, from)
  if (mirror) dab(atlas, pixels, [-p[0], p[1], p[2]], [-n[0], n[1], n[2]], r, c, [-from[0], from[1], from[2]])
  last = p
  dabs.push(performance.now() - start)
}

/** Dabs along the mouse path, close enough that the stroke has no gaps. */
function stroke(x0: number, y0: number, x1: number, y1: number) {
  const pixelsPerUnit = renderer.domElement.clientHeight / (2 * distance * Math.tan((camera.fov * Math.PI) / 360))
  const step = Math.max(6, brushRadius() * pixelsPerUnit * 0.8)
  const count = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step)
  for (let i = 1; i <= count; i++) paintAt(x0 + ((x1 - x0) * i) / count, y0 + ((y1 - y0) * i) / count)
}

let drag: { mode: 'paint' | 'orbit'; x: number; y: number } | null = null
const canvas = renderer.domElement
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener('pointerdown', (e) => {
  if (!root) return
  canvas.setPointerCapture(e.pointerId)
  const mode = e.button === 0 && hit(e.offsetX, e.offsetY) ? 'paint' : 'orbit'
  drag = { mode, x: e.offsetX, y: e.offsetY }
  if (mode === 'paint') {
    dabs = []
    renders = []
    last = null
    paintAt(e.offsetX, e.offsetY)
    changed()
  }
})
// The mouse can report many moves per frame: they are painted once per frame.
let moves: [number, number][] = []
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return
  if (drag.mode === 'orbit') {
    view(yaw - (e.offsetX - drag.x) * 0.01, pitch + (e.offsetY - drag.y) * 0.01)
    drag.x = e.offsetX
    drag.y = e.offsetY
    return
  }
  if (!moves.length) requestAnimationFrame(flush)
  moves.push([e.offsetX, e.offsetY])
})
function flush() {
  if (!moves.length) return
  for (const [x, y] of moves) {
    if (drag?.mode !== 'paint') break
    stroke(drag.x, drag.y, x, y)
    drag.x = x
    drag.y = y
  }
  moves = []
  changed()
}
for (const type of ['pointerup', 'pointercancel'] as const)
  canvas.addEventListener(type, () => {
    flush()
    drag = null
    info()
  })
canvas.addEventListener('wheel', (e) => {
  distance = Math.min(radiusOfPiece * 8, Math.max(radiusOfPiece * 1.3, distance * (e.deltaY > 0 ? 1.1 : 0.9)))
  view(yaw, pitch)
})

function changed() {
  skin.needsUpdate = true
  render()
}

// Mirror: a thin line where the x = 0 plane cuts the surface.
const mirrorLine = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#ffffff' }))
mirrorLine.visible = false
scene.add(mirrorLine)
function updateMirrorLine(positions: number[]) {
  const points: Vector3[] = []
  for (let t = 0; t < positions.length; t += 9) {
    const cut: Vector3[] = []
    for (let e = 0; e < 3; e++) {
      const a = new Vector3().fromArray(positions, t + e * 3)
      const b = new Vector3().fromArray(positions, t + ((e + 1) % 3) * 3)
      if (a.x < 0 !== b.x < 0) cut.push(a.lerp(b, a.x / (a.x - b.x)))
    }
    if (cut.length === 2) points.push(...cut)
  }
  mirrorLine.geometry.dispose()
  mirrorLine.geometry = new BufferGeometry().setFromPoints(points)
}

function info() {
  const sorted = [...dabs].sort((a, b) => a - b)
  $('info').textContent =
    `${meshes.reduce((s, m) => s + m.geometry.attributes.position.count / 3, 0)} triângulos, ${atlas.patches} retalhos, ` +
    `preparar a pele: ${buildMs.toFixed(0)} ms\n1 pontinho = ${(atlas.texelSize * 100).toFixed(1)} cm` +
    (sorted.length ? `\núltimo traço: ${sorted.length} toques, médio ${(sorted.reduce((a, b) => a + b) / sorted.length).toFixed(2)} ms, ` +
      `pior ${sorted[sorted.length - 1].toFixed(2)} ms` +
      `, desenhar a tela ${(renders.reduce((a, b) => a + b, 0) / (renders.length || 1)).toFixed(1)} ms` : '')
}

// Bar.
const select = $<HTMLSelectElement>('piece')
for (const name of Object.keys(PIECES)) select.add(new Option(name))
select.addEventListener('change', () => void open(select.value))
const toggle = (id: string, set: () => boolean) => $(id).addEventListener('click', () => $(id).classList.toggle('on', set()))
toggle('eraser', () => (erasing = !erasing))
toggle('mirror', () => {
  mirrorLine.visible = mirror = !mirror
  render()
  return mirror
})
for (const c of PALETTE) {
  const b = document.createElement('button')
  b.className = c === color ? 'color on' : 'color'
  b.style.background = c
  b.title = c
  b.addEventListener('click', () => {
    color = c
    erasing = false
    $('eraser').classList.remove('on')
    document.querySelectorAll('.color').forEach((o) => o.classList.toggle('on', o === b))
  })
  $('colors').append(b)
}
const VIEWS: [string, number, number][] = [
  ['Frente', 0, 0], ['Trás', Math.PI, 0], ['Esquerda', -Math.PI / 2, 0], ['Direita', Math.PI / 2, 0],
  ['Cima', 0, 1.55], ['Baixo', 0, -1.55],
]
for (const [name, y, p] of VIEWS) {
  const b = document.createElement('button')
  b.textContent = name
  b.addEventListener('click', () => view(y, p))
  $('views').append(b, ' ')
}
$('clear').addEventListener('click', () => {
  pixels.fill(0)
  changed()
})

function resize() {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  render()
}
addEventListener('resize', resize)
resize()
void open(select.value)
