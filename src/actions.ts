import { Box3, Vector2, Vector3 } from 'three'
import { useStore } from './store'
import type { NewObject, PartShape, Vec3 } from './store'
import { membersOf } from './groups'
import { PART_DEFAULT_SCALE, PART_LABEL } from './scene/parts'
import { MODEL_BY_ID } from './catalog/catalog'
import { boundsOf, ndcFromClient, raycastWorld, registry, restingPosition, sceneApi } from './scene/sceneApi'
import { stopCameraAnim } from './scene/cameraViews'
import { t, tName } from './i18n'
import { paintOf, workshopHistory } from './paint/paints'
import type { Paint } from './paint/paints'

const CENTER = new Vector2(0, 0)
const half = new Vector3()

const stepOf = () => {
  const s = useStore.getState()
  return s.gridOn ? s.gridStep : null
}

/** Adds a part where the screen point (or screen center) hits the world. */
export function addPart(shape: PartShape, clientX?: number, clientY?: number) {
  const point = clientX !== undefined && clientY !== undefined ? ndcFromClient(clientX, clientY) : CENTER
  const scale = PART_DEFAULT_SCALE[shape]
  const hit = point ? raycastWorld(point) : null
  half.set(scale[0] / 2, scale[1] / 2, scale[2] / 2)
  const position: Vec3 = hit ? restingPosition(hit, half.y, half, stepOf()) : [0, half.y, 0]
  useStore.getState().add({
    kind: 'part',
    shape,
    name: PART_LABEL[shape],
    color: '#a3a2a5',
    position,
    rotation: [0, 0, 0],
    scale: [...scale],
    anchored: false,
  })
}

/** Adds a catalog model where the screen point (or screen center) hits the world. */
export function addModel(modelId: string, clientX?: number, clientY?: number) {
  const info = MODEL_BY_ID.get(modelId)
  if (!info) return
  const point = clientX !== undefined && clientY !== undefined ? ndcFromClient(clientX, clientY) : CENTER
  const hit = point ? raycastWorld(point) : null
  half.set(info.size[0] / 2, info.size[1] / 2, info.size[2] / 2)
  const position: Vec3 = hit ? restingPosition(hit, half.y, half, stepOf()) : [0, half.y, 0]
  useStore.getState().add({
    kind: 'model',
    modelId,
    name: tName(info),
    color: '#ffffff',
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    anchored: false,
  })
}

type State = ReturnType<typeof useStore.getState>

/** The selected pieces: a whole set, or one object. The leader comes first. */
export function selectionIds(s: State = useStore.getState()): string[] {
  const id = s.selectedId
  if (!id || !s.objects[id]) return []
  if (s.piece) return [id]
  return [id, ...membersOf(s.objects, s.order, id).filter((m) => m !== id)]
}

/** The box around everything selected, or null while nothing is shown. */
function selectionBounds(ids: readonly string[]): Box3 | null {
  const all = new Box3()
  for (const id of ids) {
    const root = registry.get(id)
    if (root) all.union(boundsOf(root))
  }
  return all.isEmpty() ? null : all
}

/** What a copy of the selection takes along. A lone piece of a set has no blocks. */
function copyOf(s: State, ids: readonly string[]): NewObject[] {
  return ids.map((id) => {
    const { id: _id, group: _group, ...obj } = s.objects[id]
    return {
      obj: { ...obj, anchored: false },
      scripts: s.piece && s.objects[id].group ? undefined : s.scripts[id],
      paint: share(paintOf(s.objects[id], s.paints[id])),
    }
  })
}

export function duplicateSelected() {
  const s = useStore.getState()
  const ids = selectionIds(s)
  const bounds = selectionBounds(ids)
  if (!bounds) return
  const up = bounds.getSize(half).y
  // The copy takes the blocks along (like Scratch); "este objeto" becomes the copy.
  s.addMany(
    copyOf(s, ids).map((c) => ({ ...c, obj: { ...c.obj, position: [c.obj.position[0], c.obj.position[1] + up, c.obj.position[2]] } })),
    ids.length > 1,
  )
}

// Ctrl+C / Ctrl+V: an in-memory copy (one world per tab, no system clipboard).
let copied: NewObject[] = []

/** A paint that is going to be in two places: whoever changes it clones it. */
function share(paint: Paint | null): Paint | null {
  if (paint) paint.shared = true
  return paint
}

export function copySelected(): boolean {
  const s = useStore.getState()
  const ids = selectionIds(s)
  if (!ids.length) return false
  copied = copyOf(s, ids)
  return true
}

export function cutSelected() {
  if (copySelected()) deleteSelected()
}

/** Pastes the copy right where the original was, selected, ready to move. */
export function paste() {
  const s = useStore.getState()
  if (!copied.length) return s.showToast(t('Primeiro clique num objeto e aperte Ctrl+C para copiar.'))
  s.addMany(copied, copied.length > 1)
}

export function deleteSelected() {
  const s = useStore.getState()
  s.remove(selectionIds(s))
}

/** 🔒 locks or unlocks the whole set, even from one of its pieces. */
export function toggleLock() {
  const s = useStore.getState()
  const obj = s.selectedId ? s.objects[s.selectedId] : null
  if (!obj) return
  const anchored = !obj.anchored
  s.updateMany(Object.fromEntries(membersOf(s.objects, s.order, obj.id).map((id) => [id, { anchored }])))
}

/** G: start gluing pieces to the selection, or finish. */
export function toggleGlue() {
  const s = useStore.getState()
  if (s.gluing) return s.setGluing(false)
  if (!s.selectedId) return s.showToast(t('Primeiro clique numa peça. Depois aperte Grudar.'))
  if (s.order.length < 2) return s.showToast(t('Coloque outra peça no mundo para grudar nela.'))
  // Gluing from one piece of a set works on the set.
  if (s.piece) useStore.setState({ piece: false, selectedId: s.objects[s.selectedId].group })
  if (s.tool === 'sketch') s.setTool('select')
  s.setGluing(true)
}

export function focusSelected() {
  const cam = sceneApi.camera
  const b = selectionBounds(selectionIds())
  if (!b || !cam) return
  stopCameraAnim()
  const center = b.getCenter(new Vector3())
  const radius = b.getSize(new Vector3()).length() / 2
  const dir = cam.getWorldDirection(new Vector3())
  cam.position.copy(center).addScaledVector(dir, -Math.max(radius * 2.5, 6))
  sceneApi.invalidate()
}

/** L: start align mode (pick a guide object), or leave it. */
export function toggleAlign() {
  const s = useStore.getState()
  if (s.align) return s.setAlign(null)
  const obj = s.selectedId ? s.objects[s.selectedId] : null
  if (!obj) return s.showToast(t('Primeiro clique no objeto que você quer alinhar.'))
  if (obj.group && !s.piece) return s.showToast(t('Para alinhar, clique de novo numa peça do conjunto.'))
  if (obj.anchored) return s.showToast(t('Esse objeto está travado 🔒. Destrave para alinhar.'))
  if (s.order.length < 2) return s.showToast(t('Coloque outro objeto no mundo para alinhar com ele.'))
  if (s.tool === 'sketch') s.setTool('select')
  s.setAlign({ refId: null })
}

/**
 * While the draw tool is open, Desfazer/Refazer (button and Ctrl+Z/Ctrl+Y)
 * step through the sketch instead of the world: undoing the world there
 * would remove whatever was built before drawing.
 */
type History = { undo: () => void; redo: () => void }
let sketchHistory: History | null = null
export function setSketchHistory(h: History | null) {
  sketchHistory = h
}

/** In the Programar tab, Desfazer/Refazer step through the open actor's blocks (set by the block editor). */
let codeHistory: History | null = null
export function setCodeHistory(h: History | null) {
  codeHistory = h
}

export function undo() {
  if (useStore.getState().mode === 'paint') workshopHistory.current?.undo()
  else if (useStore.getState().mode === 'code') codeHistory?.undo()
  else if (sketchHistory) sketchHistory.undo()
  else useStore.getState().undo()
}

export function redo() {
  if (useStore.getState().mode === 'paint') workshopHistory.current?.redo()
  else if (useStore.getState().mode === 'code') codeHistory?.redo()
  else if (sketchHistory) sketchHistory.redo()
  else useStore.getState().redo()
}
