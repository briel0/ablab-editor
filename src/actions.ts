import { Vector2, Vector3 } from 'three'
import { useStore } from './store'
import type { PartShape, SceneObject, Vec3 } from './store'
import type { Script } from './blocks/ast'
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

export function duplicateSelected() {
  const s = useStore.getState()
  const obj = s.selectedId ? s.objects[s.selectedId] : null
  const root = obj && registry.get(obj.id)
  if (!obj || !root) return
  const size = boundsOf(root).getSize(half)
  const { id: _id, ...rest } = obj
  // The copy takes the blocks along (like Scratch); "este objeto" becomes the copy.
  s.add(
    { ...rest, position: [obj.position[0], obj.position[1] + size.y, obj.position[2]], anchored: false },
    s.scripts[obj.id], share(paintOf(obj, s.paints[obj.id])),
  )
}

// Ctrl+C / Ctrl+V: an in-memory copy (one world per tab, no system clipboard).
let copied: Omit<SceneObject, 'id'> | null = null
let copiedScripts: Script[] | undefined
let copiedPaint: Paint | null = null

/** A paint that is going to be in two places: whoever changes it clones it. */
function share(paint: Paint | null): Paint | null {
  if (paint) paint.shared = true
  return paint
}

export function copySelected(): boolean {
  const s = useStore.getState()
  const obj = s.selectedId ? s.objects[s.selectedId] : null
  if (!obj) return false
  const { id: _id, ...rest } = obj
  copied = { ...rest, anchored: false }
  copiedScripts = s.scripts[obj.id]
  copiedPaint = share(paintOf(obj, s.paints[obj.id]))
  return true
}

export function cutSelected() {
  if (copySelected()) deleteSelected()
}

/** Pastes the copy right where the original was, selected, ready to move. */
export function paste() {
  const s = useStore.getState()
  if (!copied) return s.showToast(t('Primeiro clique num objeto e aperte Ctrl+C para copiar.'))
  s.add({ ...copied }, copiedScripts, copiedPaint)
}

export function deleteSelected() {
  const s = useStore.getState()
  if (s.selectedId) s.remove(s.selectedId)
}

export function focusSelected() {
  const s = useStore.getState()
  const root = s.selectedId ? registry.get(s.selectedId) : null
  const cam = sceneApi.camera
  if (!root || !cam) return
  stopCameraAnim()
  const b = boundsOf(root)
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
