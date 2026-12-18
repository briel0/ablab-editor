// Dev tool: renders every model in catalog/selection.json, measures it and
// writes public/thumbs/<id>.png + src/catalog/catalog.json through the dev
// server (see catalogWriter in vite.config.ts). Open /tools/thumbs.html.
import {
  Box3, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import selection from '../catalog/selection.json'

const SIZE = 160
const status = document.getElementById('status')!
const grid = document.getElementById('grid')!

const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE)
renderer.setPixelRatio(1)
const scene = new Scene()
scene.add(new HemisphereLight('#ffffff', '#7a8a6a', 1.6))
const sun = new DirectionalLight('#ffffff', 1.6)
sun.position.set(20, 40, 10)
scene.add(sun)
const camera = new PerspectiveCamera(30, 1, 0.01, 1000)
const loader = new GLTFLoader()

type Pack = { dir: string; scale: number }
const packs = selection.packs as Record<string, Pack>

const out = []
for (const m of selection.models) {
  const url = `/models/${m.category}/${m.id}.glb`
  const gltf = await loader.loadAsync(url)
  const model = gltf.scene
  scene.add(model)
  const box = new Box3().setFromObject(model)
  const size = box.getSize(new Vector3())
  const center = box.getCenter(new Vector3())
  const radius = size.length() / 2
  const dir = new Vector3(1, 0.8, 1.2).normalize()
  const dist = radius / Math.sin((camera.fov * Math.PI) / 360)
  camera.position.copy(center).addScaledVector(dir, dist * 1.05)
  camera.lookAt(center)
  camera.updateProjectionMatrix()
  renderer.setClearColor(new Color('#000000'), 0)
  renderer.render(scene, camera)
  const blob: Blob = await new Promise((r) => renderer.domElement.toBlob((b) => r(b!), 'image/png'))
  await fetch(`/__ablab/thumb?id=${m.id}`, { method: 'POST', body: blob })
  scene.remove(model)

  const scale = (m as { scale?: number }).scale ?? packs[m.pack].scale
  out.push({
    id: m.id,
    name: m.name,
    en: m.en,
    category: m.category,
    url,
    thumb: `/thumbs/${m.id}.png`,
    front: m.front,
    scale,
    // size in world units after the model (or pack) scale, rounded
    size: [size.x, size.y, size.z].map((v) => Math.round(v * scale * 100) / 100),
  })
  const fig = document.createElement('figure')
  fig.innerHTML = `<img src="${URL.createObjectURL(blob)}"><figcaption></figcaption>`
  fig.querySelector('figcaption')!.textContent = `${m.name} (${out[out.length - 1].size.join(' × ')})`
  grid.append(fig)
  status.textContent = `${out.length}/${selection.models.length}`
}

await fetch('/__ablab/catalog', {
  method: 'POST',
  body: JSON.stringify({ categories: selection.categories, models: out }, null, 1),
})
status.textContent = `Pronto: ${out.length} modelos. Catálogo salvo em src/catalog/catalog.json.`
