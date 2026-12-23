import { get, set } from 'idb-keyval'
import { useStore, WORLD_NAME_MAX } from './store'
import type { PaintMap, PartShape, SceneObject, ScriptMap, Vec3 } from './store'
import { parseScripts, parseVariables } from './blocks/ast'
import type { Script, Variable } from './blocks/ast'
import { MAX_OBJECTS } from './config'
import { track } from './analytics'
import { validUnitPoints, validUnitProfile } from './scene/sketchGeometry'
import { t } from './i18n'
import { createPaint, paintOf, signatureOf } from './paint/paints'
import type { Paint } from './paint/paints'

// World file format. Bump VERSION and add a migration in parseWorld when the
// shape changes, so files kids saved keep opening.
// 1 -> 2 (18/12/2026): objects may have `scripts` (block programming). Version 1
// files just have none, so they open as they are.
// 2 -> 3 (18/12/2026): painting. `paints` holds each skin once and objects
// point at it by number; older files have none.
// 3 -> 4 (22/12/2026): operators and variables (`variables`, and blocks plugged
// into `inputs`); older files have none.
// 4 -> 5 (23/12/2026): glued sets (`group` on each piece); older files have none.
const VERSION = 5
const DB_KEY = 'ablab:world'
const SAVE_DELAY_MS = 800

interface WorldFile {
  app: 'ablab'
  version: number
  savedAt: string
  /** Optional (added later): the world's name. */
  name?: string
  objects: FileObject[]
  paints?: FilePaint[]
  variables?: Variable[]
}

interface FilePaint {
  layoutScale: Vec3
  triangles: number
  /** The skin's pixels, deflated, base64. */
  data: string
}

/** In the file, an actor's scripts go with its object (in memory they are apart, see ScriptMap). */
type FileObject = SceneObject & { scripts?: Script[]; paint?: number }

function toFile(): WorldFile {
  const { objects, order, worldName, scripts, paints, variables } = useStore.getState()
  const saved: FilePaint[] = []
  const numbers = new Map<Paint, number>()
  const numberOf = (id: string) => {
    const paint = paintOf(objects[id], paints[id])
    if (!paint?.data) return undefined
    let n = numbers.get(paint)
    if (n === undefined) {
      numbers.set(paint, (n = saved.length))
      saved.push({ layoutScale: paint.layoutScale, triangles: paint.triangles, data: paint.data })
    }
    return n
  }
  return {
    app: 'ablab',
    version: VERSION,
    savedAt: new Date().toISOString(),
    name: worldName.trim() || undefined,
    objects: order.map((id) => {
      const paint = numberOf(id)
      return {
        ...objects[id],
        ...(scripts[id]?.length ? { scripts: scripts[id] } : {}),
        ...(paint === undefined ? {} : { paint }),
      }
    }),
    paints: saved.length ? saved : undefined,
    variables: variables.length ? variables : undefined,
  }
}

const SHAPES: PartShape[] = ['block', 'sphere', 'cylinder', 'wedge']
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const vec = (v: unknown, fallback: Vec3): Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every(isNum) ? [v[0], v[1], v[2]] : fallback

const ID = /^[a-z0-9_-]{1,64}$/i
// A skin of pure noise deflates to about 1.4 million characters.
const PAINT_DATA_MAX = 1_600_000
const freshId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export interface ParsedWorld {
  objects: Record<string, SceneObject>
  order: string[]
  scripts: ScriptMap
  paints: PaintMap
  variables: Variable[]
  /** Entries that could not be read and were left out. */
  dropped: number
  name: string
}

/** Validates untrusted JSON (a file a kid picked, or the autosave) into a world, or null. */
export function parseWorld(data: unknown): ParsedWorld | null {
  if (!data || typeof data !== 'object') return null
  const f = data as Partial<WorldFile>
  if (f.app !== 'ablab' || !isNum(f.version) || f.version > VERSION || !Array.isArray(f.objects)) return null
  const objects: Record<string, SceneObject> = {}
  const order: string[] = []
  const scripts: ScriptMap = {}
  const paints: PaintMap = {}
  // Objects pointing at the same saved skin share one Paint again.
  const loaded = new Map<string, Paint>()
  let dropped = Math.max(0, f.objects.length - MAX_OBJECTS)
  for (const raw of f.objects.slice(0, MAX_OBJECTS)) {
    if (!raw || typeof raw !== 'object') {
      dropped++
      continue
    }
    const o = raw as Partial<FileObject>
    // Odd or repeated ids get a new one instead of losing the object.
    const id = typeof o.id === 'string' && ID.test(o.id) && !(o.id in objects) ? o.id : freshId()
    const sketch = o.kind === 'part' && o.shape === 'sketch'
    const sketchOk = sketch && (o.profile !== undefined ? validUnitProfile(o.profile) : validUnitPoints(o.points))
    const okPart = o.kind === 'part' && (sketch ? sketchOk : SHAPES.includes(o.shape as PartShape))
    // Models missing from the catalog are kept (shown as a box) so a catalog
    // change never deletes them from a kid's world.
    const okModel = o.kind === 'model' && typeof o.modelId === 'string' && ID.test(o.modelId)
    if (!okPart && !okModel) {
      dropped++
      continue
    }
    const scale = vec(o.scale, [1, 1, 1]).map((s) => Math.min(Math.max(s, 0.05), 512)) as Vec3
    objects[id] = {
      id,
      kind: o.kind!,
      shape: o.kind === 'part' ? o.shape : undefined,
      modelId: o.kind === 'model' ? o.modelId : undefined,
      points: sketch && o.profile === undefined ? o.points!.map(([x, z]) => [x, z] as [number, number]) : undefined,
      profile:
        sketch && o.profile !== undefined
          ? o.profile.map((piece) => piece.map((ring) => ring.map(([x, z]) => [x, z] as [number, number])))
          : undefined,
      round: sketch && typeof o.round === 'number' && o.round > 0 ? Math.min(o.round, 1) : undefined,
      name: typeof o.name === 'string' && o.name.trim() ? o.name.slice(0, 40) : 'Objeto',
      color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#a3a2a5',
      position: vec(o.position, [0, 0, 0]),
      rotation: vec(o.rotation, [0, 0, 0]),
      scale,
      anchored: o.anchored === true,
      group: typeof o.group === 'string' && ID.test(o.group) ? o.group : undefined,
    }
    order.push(id)
    const list = parseScripts(o.scripts)
    if (list.length) scripts[id] = list
    if (o.paint === undefined) continue
    const p = Array.isArray(f.paints) && Number.isInteger(o.paint) ? (f.paints[o.paint] as Partial<FilePaint>) : null
    const layout = p ? vec(p.layoutScale, [0, 0, 0]) : null
    if (
      !p || !layout?.every((s) => s > 0) || !Number.isInteger(p.triangles) ||
      typeof p.data !== 'string' || p.data.length > PAINT_DATA_MAX || !/^[A-Za-z0-9+/]+=*$/.test(p.data)
    ) {
      dropped++
      continue
    }
    const signature = signatureOf(objects[id])
    const key = `${o.paint}:${signature}`
    let paint = loaded.get(key)
    if (paint) paint.shared = true
    else loaded.set(key, (paint = createPaint(signature, layout, p.triangles!, p.data)))
    paints[id] = paint
  }
  // A set needs two pieces, and its leader must be one of them.
  const sets = new Map<string, string[]>()
  for (const id of order) {
    const group = objects[id].group
    if (group) sets.set(group, [...(sets.get(group) ?? []), id])
  }
  for (const [group, ids] of sets) {
    const leader = ids.length < 2 ? undefined : ids.includes(group) ? group : ids[0]
    for (const id of ids) objects[id].group = leader
  }
  const name = typeof f.name === 'string' ? f.name.trim().slice(0, WORLD_NAME_MAX) : ''
  return { objects, order, scripts, paints, variables: parseVariables(f.variables), dropped, name }
}

// ---- autosave to IndexedDB ----
//
// Rule: never write over a saved world this tab did not fully read.
//  - read error            -> no autosave this session
//  - unreadable or partial -> keep the original under BACKUP_KEY first
//  - another tab is open   -> only the first tab saves (Web Locks)

const BACKUP_KEY = 'ablab:world:backup'
const LOCK = 'ablab:world'

let timer: ReturnType<typeof setTimeout> | undefined
let saving = false // autosave on
let dirty = false // world changed in this tab since it was loaded
let loading = false

/** Grava já o que estiver esperando o autosave (antes de recarregar a página). */
export async function flushSave() {
  if (timer) await saveNow()
}

async function saveNow() {
  clearTimeout(timer)
  timer = undefined
  if (!saving) return
  try {
    await set(DB_KEY, toFile())
  } catch {
    // Private mode / blocked storage: the file buttons still work.
  }
}

const OTHER_TAB = () =>
  t('O AbLab3D já está aberto em outra aba. Esta aba não salva sozinha: use 💾 Salvar ou feche uma das abas.')
const READ_FAILED = () =>
  t('Não consegui abrir o mundo salvo neste navegador. O que você fizer agora não é salvo sozinho: use 💾 Salvar.')

/** Holds the world lock for the life of the tab. false = another tab has it. */
function tryLock(): Promise<boolean> {
  const locks = navigator.locks
  if (!locks) return Promise.resolve(true) // old browser: behave as before
  return new Promise((resolve) => {
    locks
      .request(LOCK, { ifAvailable: true }, (lock) => {
        resolve(!!lock)
        return lock ? new Promise<void>(() => {}) : undefined
      })
      .catch(() => resolve(true))
  })
}

/** Reads the saved world into the store. false = could not read it. */
async function loadSaved(): Promise<boolean> {
  let raw: unknown
  try {
    raw = await get(DB_KEY)
  } catch {
    return false
  }
  if (raw === undefined) return true
  const world = parseWorld(raw)
  if (!world || world.dropped) {
    // Keep the original before anything can write over it.
    try {
      await set(BACKUP_KEY, raw)
    } catch {
      return false
    }
    useStore.getState().setSaveNotice({
      kind: 'backup',
      text: world
        ? t('{n} coisa(s) do seu mundo não puderam ser abertas. Guardei uma cópia do mundo antigo.', { n: world.dropped })
        : t('Seu mundo salvo foi feito numa versão diferente do AbLab3D. Guardei uma cópia dele.'),
    })
  }
  if (world?.order.length || world?.name || world?.variables.length) {
    loading = true
    useStore.getState().loadWorld({ objects: world.objects, order: world.order }, world.scripts, world.paints, world.variables)
    useStore.getState().setWorldName(world.name)
    loading = false
  }
  return true
}

/** Loads the last world, then saves after every change. Call once at startup. */
export async function startAutosave() {
  useStore.subscribe((s, prev) => {
    if (
      loading ||
      (s.objects === prev.objects && s.order === prev.order && s.scripts === prev.scripts && s.variables === prev.variables && s.worldName === prev.worldName &&
        s.paints === prev.paints && s.paintRev === prev.paintRev)
    )
      return
    dirty = true
    if (!saving) return
    clearTimeout(timer)
    timer = setTimeout(saveNow, SAVE_DELAY_MS)
  })
  // Flush a pending save when the tab is hidden or closed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer) void saveNow()
  })

  const owner = await tryLock()
  const read = await loadSaved()
  const st = useStore.getState()
  if (!read) return st.setSaveNotice({ kind: 'off', text: READ_FAILED() })
  if (owner) {
    saving = true
    return
  }
  st.setSaveNotice({ kind: 'off', text: OTHER_TAB() })
  // When the other tab closes, take over, but only if nothing was changed
  // here (otherwise saving this tab would drop the other tab's work).
  // If it can't take over, it lets the lock go so a new tab can save.
  void navigator.locks.request(LOCK, async () => {
    if (dirty || !(await loadSaved())) return
    saving = true
    if (useStore.getState().saveNotice?.text === OTHER_TAB()) useStore.getState().setSaveNotice(null)
    return new Promise<void>(() => {})
  })
}

/** Downloads the copy kept aside when an old world couldn't be fully opened. */
export async function downloadBackup() {
  try {
    const raw = await get(BACKUP_KEY)
    if (raw !== undefined) download(JSON.stringify(raw, null, 1), 'mundo-antigo-ablab')
  } catch {
    useStore.getState().showToast(t('Não consegui pegar a cópia do mundo antigo.'))
  }
}

// ---- file buttons ----

function download(json: string, baseName: string) {
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const d = new Date()
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  a.href = url
  a.download = `${baseName}-${stamp}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** The world's name as a safe file name ('' if nothing usable is left). */
function fileNameOf(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // "Castelo de Gelo" -> "castelo-de-gelo"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function exportWorld() {
  const name = fileNameOf(useStore.getState().worldName)
  download(JSON.stringify(toFile(), null, 1), name || 'meu-mundo-ablab')
  track('world_exported', { objects: useStore.getState().order.length })
}

// "castelo-de-gelo-2026-12-16.json" -> "castelo de gelo"; our default name -> ''.
function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.json$/i, '').replace(/[-_ ]?\d{4}-\d{2}-\d{2}( ?\(\d+\))?$/, '')
  if (/^(meu-mundo-ablab|mundo-antigo-ablab)$/.test(base)) return ''
  return base.replace(/[-_]+/g, ' ').trim()
}

export function importWorld(file: File) {
  const s = useStore.getState()
  // 80 MB fits 50 paintings of pure noise.
  if (file.size > 80_000_000) return s.showToast(t('Esse arquivo é grande demais para ser um mundo do AbLab3D.'))
  file
    .text()
    .then((text) => {
      const world = parseWorld(JSON.parse(text))
      if (!world) throw new Error('invalid')
      s.replaceWorld({ objects: world.objects, order: world.order }, world.scripts, world.paints, world.variables)
      s.setWorldName(world.name || nameFromFile(file.name))
      const skipped = world.dropped ? t(' {n} coisa(s) não puderam ser abertas.', { n: world.dropped }) : ''
      s.showToast(t('Mundo aberto! ({n} objetos){skipped} Ctrl+Z volta ao anterior.', { n: world.order.length, skipped }))
      track('world_imported', { objects: world.order.length })
    })
    .catch(() => s.showToast(t('Não consegui abrir esse arquivo. Ele é um mundo do AbLab3D (.json)?')))
}

export function newWorld() {
  const s = useStore.getState()
  if (!s.order.length && !s.variables.length) return
  s.replaceWorld({ objects: {}, order: [] })
  s.setWorldName('')
  s.showToast(t('Mundo novo! Ctrl+Z traz o anterior de volta.'))
}
