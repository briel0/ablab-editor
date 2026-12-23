import { create } from 'zustand'
import { MAX_OBJECTS, DEFAULT_GRID_STEP, DEFAULT_ROTATE_STEP_DEG } from './config'
import { track } from './analytics'
import { t } from './i18n'
import { cloneScripts } from './blocks/ast'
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
type HistoryEntry = World & { scripts?: ScriptMap; paints?: PaintMap; variables?: Variable[] }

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
  /** Align mode (L): null = off; refId null = waiting for the guide object. */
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
  update: (id: string, patch: Partial<SceneObject>) => void
  remove: (id: string) => void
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
function snapshot(s: State, withScripts = false): Pick<State, 'past' | 'future'> {
  const entry: HistoryEntry = { objects: s.objects, order: s.order }
  if (withScripts) {
    entry.scripts = s.scripts
    entry.paints = s.paints
    entry.variables = s.variables
  }
  const past = [...s.past, entry]
  if (past.length > HISTORY_LIMIT) past.shift()
  return { past, future: [] }
}

// The step undo/redo puts on the other stack: with the scripts only when the
// step it applies swaps them (a whole-world replace).
function current(s: State, withScripts: boolean): HistoryEntry {
  return withScripts
    ? { objects: s.objects, order: s.order, scripts: s.scripts, paints: s.paints, variables: s.variables }
    : { objects: s.objects, order: s.order }
}

// After undo/redo: keep the selection (and align mode) only if still there.
function keepSelection(s: State, w: World): Pick<State, 'selectedId' | 'align'> {
  const selectedId = s.selectedId && w.objects[s.selectedId] ? s.selectedId : null
  const refId = s.align?.refId
  const align = selectedId && s.align && (!refId || w.objects[refId]) ? s.align : null
  return { selectedId, align }
}

export const useStore = create<State>((set, get) => ({
  objects: {},
  order: [],
  mode: 'build',
  running: false,
  hoverId: null,
  setHover: (hoverId) => set({ hoverId }),
  setRunning: (running) => set({ running }),
  picking: null,
  codeCanUndo: false,
  codeCanRedo: false,
  paintCanUndo: false,
  paintCanRedo: false,
  paints: {},
  paintRev: 0,
  selectedId: null,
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

  add: (obj, scripts, paint) => {
    const s = get()
    if (s.order.length >= MAX_OBJECTS) {
      s.showToast(t('Seu mundo já tem {n} objetos! Apague alguns para colocar mais.', { n: MAX_OBJECTS }))
      return null
    }
    const id = newId()
    set({
      ...snapshot(s),
      objects: { ...s.objects, [id]: { ...obj, id } },
      order: [...s.order, id],
      selectedId: id,
      ...(scripts?.length ? { scripts: { ...s.scripts, [id]: cloneScripts(scripts) } } : {}),
      ...(paint ? { paints: { ...s.paints, [id]: paint } } : {}),
    })
    track('object_added', { kind: obj.kind })
    return id
  },

  update: (id, patch) => {
    const s = get()
    const cur = s.objects[id]
    if (!cur) return
    set({ ...snapshot(s), objects: { ...s.objects, [id]: { ...cur, ...patch } } })
  },

  remove: (id) => {
    const s = get()
    if (!s.objects[id]) return
    const objects = { ...s.objects }
    delete objects[id]
    set({
      ...snapshot(s),
      objects,
      order: s.order.filter((o) => o !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      align: s.selectedId === id || s.align?.refId === id ? null : s.align,
    })
  },

  // Programar and Pintar: plain selecting only (no handles, no drawing, no align).
  setMode: (mode) => set({ mode, picking: null, ...(mode !== 'build' ? { tool: 'select' as Tool, align: null } : {}) }),
  setPicking: (picking) => set({ picking }),
  select: (id) => set((s) => (id === s.selectedId ? {} : { selectedId: id, align: null })),
  setAlign: (align) => set({ align }),
  setTool: (tool) => set({ tool, align: null }),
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
    set({
      past: s.past.slice(0, -1),
      future: [current(s, !!prev.scripts), ...s.future],
      ...prev,
      ...keepSelection(s, prev),
    })
  },

  redo: () => {
    const s = get()
    const next = s.future[0]
    if (!next) return
    set({
      past: [...s.past, current(s, !!next.scripts)],
      future: s.future.slice(1),
      ...next,
      ...keepSelection(s, next),
    })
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
    set({ ...world, scripts, paints, variables, past: [], future: [], selectedId: null, align: null }),
  replaceWorld: (world, scripts = {}, paints = {}, variables = []) =>
    set((s) => ({ ...snapshot(s, true), ...world, scripts, paints, variables, selectedId: null, align: null })),

  showToast: (msg) => set({ toast: msg }),
  setSaveNotice: (saveNotice) => set({ saveNotice }),
  setWorldName: (name) => set({ worldName: name.slice(0, WORLD_NAME_MAX) }),
}))
