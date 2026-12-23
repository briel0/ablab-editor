import { create } from 'zustand'
import { BLOCKS_PER_ACTOR_MAX, MAX_OBJECTS, DEFAULT_GRID_STEP, DEFAULT_ROTATE_STEP_DEG } from './config'
import { track } from './analytics'
import { t } from './i18n'
import { cloneScripts, countBlocks } from './blocks/ast'
import { leaderOf, leaveGroups, membersOf, moveScripts, ownersOf, redistribute } from './groups'
import type { Owners } from './groups'
import type { Script, Variable } from './blocks/ast'
import type { Paint } from './paint/paints'

export type Vec3 = [number, number, number]
export type PartShape = 'block' | 'sphere' | 'cylinder' | 'wedge'
export type Tool = 'select' | 'move' | 'rotate' | 'scale' | 'sketch'
/** What the ✏️ Draw tool makes: free lines or a ready shape. */
export type SketchMode = 'lines' | 'rect' | 'circle' | 'polygon'
export const POLYGON_SIDES_MIN = 3
export const POLYGON_SIDES_MAX = 8
/** How objects are drawn (like Fusion's visual styles). */
export type ViewMode = 'shaded' | 'edges'
/** Drawn outline, normalized to a unit square: [x, z] pairs in [-0.5, 0.5]. */
export type SketchPoints = [number, number][]
/** Drawn pieces with holes (see sketchGeometry's Profile), same unit square. */
export type SketchProfile = SketchPoints[][]
/** Joining or cutting the next shape drawn in a sketch. */
export type SketchOp = 'add' | 'cut'

export interface SceneObject {
  id: string
  kind: 'part' | 'model'
  shape?: PartShape | 'sketch'
  /** Old drawn shapes (one outline); newer ones use `profile`. */
  points?: SketchPoints
  profile?: SketchProfile
  /** Drawn shapes only: how round the corners are, 0 (sharp) to 1 (most). */
  round?: number
  modelId?: string
  name: string
  color: string
  position: Vec3
  rotation: Vec3
  scale: Vec3
  anchored: boolean
  /** Glued set: the id of its leader piece (see groups.ts). */
  group?: string
}

/** One object to add: several at once are one undo step. */
export interface NewObject {
  obj: Omit<SceneObject, 'id' | 'group'>
  scripts?: readonly Script[]
  paint?: Paint | null
}

interface World {
  objects: Record<string, SceneObject>
  order: string[]
}

/** Scripts of each actor, by object id. */
export type ScriptMap = Record<string, Script[]>

/** Paint of each object, by object id. Treated like the scripts by undo. */
export type PaintMap = Record<string, Paint>

/**
 * An undo step of the world. Scripts are NOT in it: the world's Ctrl+Z never
 * touches blocks (the Programar tab has its own undo per actor). Deleting an
 * object keeps its scripts here, so undoing the delete brings them back.
 * Only replacing the whole world (open a file, new world) carries the scripts.
 */
type HistoryEntry = World & {
  scripts?: ScriptMap
  paints?: PaintMap
  variables?: Variable[]
  /** Grudar/Soltar move blocks between pieces: only who had each stack is kept. */
  owners?: Owners
}

const HISTORY_LIMIT = 100
export const WORLD_NAME_MAX = 40

/** 'off': autosave is off this session; 'backup': a copy of the old world was kept. */
export interface SaveNotice {
  kind: 'off' | 'backup'
  text: string
}

/** 'build': montar (the usual screen); 'code': Programar; 'paint': Pintar. */
export type Mode = 'build' | 'code' | 'paint'

interface State extends World {
  mode: Mode
  /** ▶ was pressed: the blocks are running (the world is moved outside the store). */
  running: boolean
  /** Object to outline while the mouse is over a block that points at it. */
  hoverId: string | null
  setHover: (id: string | null) => void
  setRunning: (on: boolean) => void
  /** "🎯 escolher no mundo": the next click on an object goes here instead of selecting. */
  picking: ((id: string) => void) | null
  /** The block editor has something to undo / redo for the open actor. */
  codeCanUndo: boolean
  codeCanRedo: boolean
  paintCanUndo: boolean
  paintCanRedo: boolean
  paints: PaintMap
  /** Bumped when a paint's saved data is ready, so the autosave runs. */
  paintRev: number
  selectedId: string | null
  /** Only the selected piece, not the whole set it is glued in. */
  piece: boolean
  /** 🔗 Grudar is on: clicking a piece glues it to the selection. */
  gluing: boolean
  /** Bumped when blocks change actors (the editor drops its undo stacks). */
  ownerRev: number
  /** Align mode (L) (L): null = off; refId null = waiting for the guide object. */
  align: { refId: string | null } | null
  tool: Tool
  sketchMode: SketchMode
  polygonSides: number
  sketchOp: SketchOp
  /** The open sketch has shapes (enables "Dar altura"). */
  sketchHasShapes: boolean
  /** The open sketch has something to undo / redo (Desfazer/Refazer buttons). */
  sketchCanUndo: boolean
  sketchCanRedo: boolean
  /** Bumped by the "Dar altura" button; the draw tool listens. */
  sketchDone: number
  viewMode: ViewMode
  gridOn: boolean
  gridStep: number
  rotateStepDeg: number
  past: HistoryEntry[]
  future: HistoryEntry[]
  scripts: ScriptMap
  /** Variables "para todos". Carried with the scripts by undo. */
  variables: Variable[]
  toast: string | null
  /** Lasting warning about saving (not saving, or an old world was kept aside). */
  saveNotice: SaveNotice | null
  /** Name the kid gave the world ('' = none); used as the file name. Not undoable. */
  worldName: string

  /** `scripts` (duplicating, pasting) are copied with fresh ids; `paint` is shared. */
  add: (obj: Omit<SceneObject, 'id'>, scripts?: readonly Script[], paint?: Paint | null) => string | null
  /** Adds several objects (a copy of a set: `glued`); the first one leads. */
  addMany: (list: readonly NewObject[], glued: boolean) => string | null
  update: (id: string, patch: Partial<SceneObject>) => void
  /** Several objects in one undo step. */
  updateMany: (patches: Record<string, Partial<SceneObject>>) => void
  /** Removes these objects, taking them out of their sets first. */
  remove: (ids: readonly string[]) => void
  setGluing: (on: boolean) => void
  /** Glues the set of `id` to the selected one. */
  glue: (id: string) => void
  /** A single piece leaves its set; a whole set comes apart. */
  unglue: () => void
  /** Selects one piece of a set, without the rest. */
  dive: (id: string) => void
  setMode: (mode: Mode) => void
  setPicking: (fn: ((id: string) => void) | null) => void
  select: (id: string | null) => void
  setAlign: (align: { refId: string | null } | null) => void
  setTool: (tool: Tool) => void
  setSketchMode: (mode: SketchMode) => void
  setSketchOp: (op: SketchOp) => void
  setPolygonSides: (n: number) => void
  setViewMode: (mode: ViewMode) => void
  setGrid: (on: boolean, step?: number) => void
  undo: () => void
  redo: () => void
  /** Changes an actor's scripts (not a world undo step). */
  setScripts: (id: string, scripts: Script[]) => void
  setPaint: (id: string, paint: Paint) => void
  /** Creating, renaming, or what a run left in them (not a world undo step). */
  setVariables: (variables: Variable[]) => void
  loadWorld: (world: World, scripts?: ScriptMap, paints?: PaintMap, variables?: Variable[]) => void
  /** Like loadWorld, but undoable (Ctrl+Z brings the old world back, with its scripts). */
  replaceWorld: (world: World, scripts?: ScriptMap, paints?: PaintMap, variables?: Variable[]) => void
  showToast: (msg: string | null) => void
  setSaveNotice: (notice: SaveNotice | null) => void
  setWorldName: (name: string) => void
}

// View settings (not part of the world): remembered per browser.
const PREFS_KEY = 'ablab3d:view'
interface Prefs {
  viewMode: ViewMode
  gridOn: boolean
  gridStep: number
}
function readPrefs(): Prefs {
  const d: Prefs = { viewMode: 'shaded', gridOn: true, gridStep: DEFAULT_GRID_STEP }
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>
    return {
      viewMode: p.viewMode === 'edges' ? 'edges' : d.viewMode,
      gridOn: typeof p.gridOn === 'boolean' ? p.gridOn : d.gridOn,
      gridStep: typeof p.gridStep === 'number' && p.gridStep > 0 && p.gridStep <= 16 ? p.gridStep : d.gridStep,
    }
  } catch {
    return d
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    /* no storage: just not remembered */
  }
}
const prefsOf = (s: Prefs): Prefs => ({ viewMode: s.viewMode, gridOn: s.gridOn, gridStep: s.gridStep })

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

// Snapshots are cheap: updates are immutable, so we keep references.
function snapshot(s: State, withScripts = false, owners?: Owners): Pick<State, 'past' | 'future'> {
  const entry: HistoryEntry = { objects: s.objects, order: s.order }
  if (withScripts) {
    entry.scripts = s.scripts
    entry.paints = s.paints
    entry.variables = s.variables
  }
  if (owners && Object.keys(owners).length) entry.owners = owners
  const past = [...s.past, entry]
  if (past.length > HISTORY_LIMIT) past.shift()
  return { past, future: [] }
}

/** For a step that moves blocks between actors: the state change plus who had each stack. */
function regroup(s: State, objects: State['objects'], scripts: ScriptMap, order = s.order) {
  const moved = new Set<string>()
  for (const [actor, list] of Object.entries(s.scripts)) if (scripts[actor] !== list) for (const x of list) moved.add(x.id)
  const owners = ownersOf(s.scripts, moved)
  return { ...snapshot(s, false, owners), objects, order, scripts, ownerRev: moved.size ? s.ownerRev + 1 : s.ownerRev }
}

// The step undo/redo puts on the other stack: with the scripts only when the
// step it applies swaps them (a whole-world replace), or with who holds each
// stack now when it moves them.
function current(s: State, applying: HistoryEntry): HistoryEntry {
  if (applying.scripts)
    return { objects: s.objects, order: s.order, scripts: s.scripts, paints: s.paints, variables: s.variables }
  const entry: HistoryEntry = { objects: s.objects, order: s.order }
  if (applying.owners) entry.owners = ownersOf(s.scripts, new Set(Object.keys(applying.owners)))
  return entry
}

// What undo/redo changes. The selection (and align mode) stays only if still there.
function apply(s: State, { owners, ...entry }: HistoryEntry): Partial<State> {
  let selectedId = s.selectedId && entry.objects[s.selectedId] ? s.selectedId : null
  const group = selectedId ? entry.objects[selectedId].group : undefined
  const piece = s.piece && !!group
  if (group && !piece) selectedId = group
  const refId = s.align?.refId
  const align = selectedId && s.align && (!refId || entry.objects[refId]) ? s.align : null
  return {
    ...entry,
    ...(owners ? { scripts: redistribute(s.scripts, owners), ownerRev: s.ownerRev + 1 } : {}),
    selectedId,
    piece,
    gluing: false,
    align,
  }
}

export const useStore = create<State>((set, get) => ({
  objects: {},
  order: [],
  mode: 'build',
  running: false,
  hoverId: null,
  setHover: (hoverId) => set({ hoverId }),
  setRunning: (running) => set(running ? { running, gluing: false } : { running }),
  picking: null,
  codeCanUndo: false,
  codeCanRedo: false,
  paintCanUndo: false,
  paintCanRedo: false,
  paints: {},
  paintRev: 0,
  selectedId: null,
  piece: false,
  gluing: false,
  ownerRev: 0,
  align: null,
  tool: 'select',
  sketchMode: 'lines',
  polygonSides: 6,
  sketchOp: 'add',
  sketchHasShapes: false,
  sketchCanUndo: false,
  sketchCanRedo: false,
  sketchDone: 0,
  ...readPrefs(),
  rotateStepDeg: DEFAULT_ROTATE_STEP_DEG,
  past: [],
  future: [],
  scripts: {},
  variables: [],
  toast: null,
  saveNotice: null,
  worldName: '',

  add: (obj, scripts, paint) => get().addMany([{ obj, scripts, paint }], false),

  addMany: (list, glued) => {
    const s = get()
    if (!list.length) return null
    if (s.order.length + list.length > MAX_OBJECTS) {
      s.showToast(t('Seu mundo já tem {n} objetos! Apague alguns para colocar mais.', { n: MAX_OBJECTS }))
      return null
    }
    const ids = list.map(newId)
    const group = glued && ids.length > 1 ? ids[0] : undefined
    const objects = { ...s.objects }
    const scripts = { ...s.scripts }
    const paints = { ...s.paints }
    list.forEach((item, i) => {
      const id = ids[i]
      objects[id] = { ...item.obj, id, ...(group ? { group } : {}) }
      if (item.scripts?.length) scripts[id] = cloneScripts(item.scripts)
      if (item.paint) paints[id] = item.paint
    })
    set({ ...snapshot(s), objects, scripts, paints, order: [...s.order, ...ids], selectedId: ids[0], piece: false, gluing: false })
    for (const item of list) track('object_added', { kind: item.obj.kind })
    return ids[0]
  },

  update: (id, patch) => get().updateMany({ [id]: patch }),

  updateMany: (patches) => {
    const s = get()
    const ids = Object.keys(patches).filter((id) => s.objects[id])
    if (!ids.length) return
    const objects = { ...s.objects }
    for (const id of ids) objects[id] = { ...objects[id], ...patches[id] }
    set({ ...snapshot(s), objects })
  },

  remove: (ids) => {
    const s = get()
    const gone = new Set(ids.filter((id) => s.objects[id]))
    if (!gone.size) return
    const left = leaveGroups(s.objects, s.order, s.scripts, gone)
    // A deleted object keeps its own blocks, so undoing brings them back.
    for (const id of gone) delete left.objects[id]
    const selectedGone = !!s.selectedId && gone.has(s.selectedId)
    set({
      ...regroup(s, left.objects, left.scripts, s.order.filter((o) => !gone.has(o))),
      selectedId: selectedGone ? null : s.selectedId,
      piece: selectedGone ? false : s.piece && !!left.objects[s.selectedId!]?.group,
      gluing: false,
      align: selectedGone || (s.align?.refId && gone.has(s.align.refId)) ? null : s.align,
    })
  },

  setGluing: (gluing) => set({ gluing, ...(gluing ? { tool: 'select' as Tool, align: null } : {}) }),

  glue: (id) => {
    const s = get()
    if (!s.selectedId || !s.objects[id]) return
    const a = leaderOf(s.objects, s.selectedId)
    const b = leaderOf(s.objects, id)
    if (a === b) return
    const first = membersOf(s.objects, s.order, a)
    const added = membersOf(s.objects, s.order, b)
    if ([...first, ...added].some((m) => s.objects[m].anchored))
      return s.showToast(t('Peça travada 🔒 não gruda. Destrave primeiro.'))
    if (countBlocks(s.scripts[a] ?? []) + countBlocks(s.scripts[b] ?? []) > BLOCKS_PER_ACTOR_MAX)
      return s.showToast(t('Os blocos dessas peças juntos passam de {n}. Apague alguns para grudar.', { n: BLOCKS_PER_ACTOR_MAX }))
    const objects = { ...s.objects }
    for (const m of [...first, ...added]) objects[m] = { ...objects[m], group: a }
    set({ ...regroup(s, objects, moveScripts(s.scripts, b, a)), selectedId: a, piece: false })
  },

  unglue: () => {
    const s = get()
    const id = s.selectedId
    if (!id || !s.objects[id]?.group) return
    const leaving = new Set(s.piece ? [id] : membersOf(s.objects, s.order, id))
    // Coming apart whole, the blocks stay with the leader.
    const { objects, scripts } = leaveGroups(s.objects, s.order, s.scripts, leaving)
    set({ ...regroup(s, objects, scripts), piece: false, gluing: false })
  },

  dive: (id) => set((s) => (s.objects[id]?.group ? { selectedId: id, piece: true, gluing: false, align: null } : {})),

  // Programar and Pintar: plain selecting only (no handles, no drawing, no align).
  setMode: (mode) =>
    set((s) => {
      const next: Partial<State> = { mode, picking: null, gluing: false }
      if (mode !== 'build') Object.assign(next, { tool: 'select' as Tool, align: null })
      const glued = s.selectedId ? s.objects[s.selectedId]?.group : undefined
      // Programar works on the whole set; Pintar on one piece at a time.
      if (glued && mode === 'code') Object.assign(next, { selectedId: glued, piece: false })
      if (glued && mode === 'paint' && !s.piece) next.selectedId = null
      return next
    }),
  setPicking: (picking) => set({ picking }),
  // Clicking a glued piece takes the whole set, unless already working inside it.
  select: (id) =>
    set((s) => {
      const group = id ? s.objects[id]?.group : undefined
      const inside = !!group && s.piece && !!s.selectedId && s.objects[s.selectedId]?.group === group
      const piece = !!group && (s.mode === 'paint' || (s.mode === 'build' && inside))
      const selectedId = group && !piece ? group : id
      return selectedId === s.selectedId && piece === s.piece ? {} : { selectedId, piece, gluing: false, align: null }
    }),
  setAlign: (align) => set({ align }),
  setTool: (tool) => set({ tool, align: null, gluing: false }),
  setSketchMode: (sketchMode) => set({ sketchMode }),
  setSketchOp: (sketchOp) => set({ sketchOp }),
  setPolygonSides: (n) =>
    set({ polygonSides: Math.min(POLYGON_SIDES_MAX, Math.max(POLYGON_SIDES_MIN, Math.round(n))) }),
  setViewMode: (viewMode) => {
    set({ viewMode })
    savePrefs(prefsOf(get()))
  },
  setGrid: (on, step) => {
    set((s) => ({ gridOn: on, gridStep: step ?? s.gridStep }))
    savePrefs(prefsOf(get()))
  },

  undo: () => {
    const s = get()
    const prev = s.past[s.past.length - 1]
    if (!prev) return
    set({ past: s.past.slice(0, -1), future: [current(s, prev), ...s.future], ...apply(s, prev) })
  },

  redo: () => {
    const s = get()
    const next = s.future[0]
    if (!next) return
    set({ past: [...s.past, current(s, next)], future: s.future.slice(1), ...apply(s, next) })
  },

  setScripts: (id, scripts) =>
    set((s) => {
      if (!s.objects[id]) return {}
      const next = { ...s.scripts }
      if (scripts.length) next[id] = scripts
      else delete next[id]
      return { scripts: next }
    }),

  setPaint: (id, paint) => set((s) => (s.objects[id] ? { paints: { ...s.paints, [id]: paint } } : {})),

  setVariables: (variables) => set({ variables }),

  loadWorld: (world, scripts = {}, paints = {}, variables = []) =>
    set({ ...world, scripts, paints, variables, past: [], future: [], selectedId: null, piece: false, gluing: false, align: null }),
  replaceWorld: (world, scripts = {}, paints = {}, variables = []) =>
    set((s) => ({ ...snapshot(s, true), ...world, scripts, paints, variables, selectedId: null, piece: false, gluing: false, align: null })),

  showToast: (msg) => set({ toast: msg }),
  setSaveNotice: (saveNotice) => set({ saveNotice }),
  setWorldName: (name) => set({ worldName: name.slice(0, WORLD_NAME_MAX) }),
}))
