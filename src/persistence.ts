import { get, set } from 'idb-keyval'
import { useStore } from './store'
import type { PartShape, SceneObject, Vec3 } from './store'
import { MAX_OBJECTS } from './config'
import { track } from './analytics'
import { MODEL_BY_ID } from './catalog/catalog'
import { validUnitPoints } from './scene/sketchGeometry'

// World file format. Bump VERSION and add a migration in parseWorld when the
// shape changes, so files kids saved keep opening.
const VERSION = 1
const DB_KEY = 'ablab:world'
const SAVE_DELAY_MS = 800

interface WorldFile {
  app: 'ablab'
  version: number
  savedAt: string
  objects: SceneObject[]
}

function toFile(): WorldFile {
  const { objects, order } = useStore.getState()
  return {
    app: 'ablab',
    version: VERSION,
    savedAt: new Date().toISOString(),
    objects: order.map((id) => objects[id]),
  }
}

const SHAPES: PartShape[] = ['block', 'sphere', 'cylinder', 'wedge']
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const vec = (v: unknown, fallback: Vec3): Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every(isNum) ? [v[0], v[1], v[2]] : fallback

/** Validates untrusted JSON (a file a kid picked) into a world, or null. */
export function parseWorld(data: unknown): { objects: Record<string, SceneObject>; order: string[] } | null {
  if (!data || typeof data !== 'object') return null
  const f = data as Partial<WorldFile>
  if (f.app !== 'ablab' || !isNum(f.version) || f.version > VERSION || !Array.isArray(f.objects)) return null
  const objects: Record<string, SceneObject> = {}
  const order: string[] = []
  for (const raw of f.objects.slice(0, MAX_OBJECTS)) {
    if (!raw || typeof raw !== 'object') continue
    const o = raw as Partial<SceneObject>
    const id = typeof o.id === 'string' && o.id.length <= 64 ? o.id : Math.random().toString(36).slice(2)
    if (objects[id]) continue
    const sketch = o.kind === 'part' && o.shape === 'sketch'
    if (sketch && !validUnitPoints(o.points)) continue
    if (o.kind === 'part' && !sketch && !SHAPES.includes(o.shape as PartShape)) continue
    if (o.kind !== 'part' && !(o.kind === 'model' && typeof o.modelId === 'string' && MODEL_BY_ID.has(o.modelId))) continue
    const scale = vec(o.scale, [1, 1, 1]).map((s) => Math.min(Math.max(s, 0.05), 512)) as Vec3
    objects[id] = {
      id,
      kind: o.kind,
      shape: o.kind === 'part' ? o.shape : undefined,
      modelId: o.kind === 'model' ? o.modelId : undefined,
      points: sketch ? o.points!.map(([x, z]) => [x, z] as [number, number]) : undefined,
      name: typeof o.name === 'string' && o.name.trim() ? o.name.slice(0, 40) : 'Objeto',
      color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#a3a2a5',
      position: vec(o.position, [0, 0, 0]),
      rotation: vec(o.rotation, [0, 0, 0]),
      scale,
      anchored: o.anchored === true,
    }
    order.push(id)
  }
  return { objects, order }
}

// ---- autosave to IndexedDB ----

let timer: ReturnType<typeof setTimeout> | undefined
let ready = false

async function saveNow() {
  clearTimeout(timer)
  timer = undefined
  try {
    await set(DB_KEY, toFile())
  } catch {
    // Private mode / blocked storage: the file buttons still work.
  }
}

/** Loads the last world, then saves after every change. Call once at startup. */
export async function startAutosave() {
  try {
    const world = parseWorld(await get(DB_KEY))
    if (world && world.order.length) useStore.getState().loadWorld(world)
  } catch {
    // ignore: start with an empty world
  }
  ready = true
  useStore.subscribe((s, prev) => {
    if (!ready || (s.objects === prev.objects && s.order === prev.order)) return
    clearTimeout(timer)
    timer = setTimeout(saveNow, SAVE_DELAY_MS)
  })
  // Flush a pending save when the tab is hidden or closed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer) void saveNow()
  })
}

// ---- file buttons ----

export function exportWorld() {
  const blob = new Blob([JSON.stringify(toFile(), null, 1)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const d = new Date()
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  a.href = url
  a.download = `meu-mundo-ablab-${stamp}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  track('world_exported', { objects: useStore.getState().order.length })
}

export function importWorld(file: File) {
  const s = useStore.getState()
  if (file.size > 5_000_000) return s.showToast('Esse arquivo é grande demais para ser um mundo do AbLab3D.')
  file
    .text()
    .then((text) => {
      const world = parseWorld(JSON.parse(text))
      if (!world) throw new Error('invalid')
      s.replaceWorld(world)
      s.showToast(`Mundo aberto! (${world.order.length} objetos) — Ctrl+Z volta ao anterior.`)
      track('world_imported', { objects: world.order.length })
    })
    .catch(() => s.showToast('Não consegui abrir esse arquivo. Ele é um mundo do AbLab3D (.json)?'))
}

export function newWorld() {
  const s = useStore.getState()
  if (!s.order.length) return
  s.replaceWorld({ objects: {}, order: [] })
  s.showToast('Mundo novo! Ctrl+Z traz o anterior de volta.')
}
