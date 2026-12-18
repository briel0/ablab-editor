import { MAX_OBJECTS } from '../config'
import { MODELS } from '../catalog/catalog'
import { PALETTE, PART_DEFAULT_SCALE } from '../scene/parts'
import type { PartShape, SceneObject, ScriptMap, SketchPoints, Vec3 } from '../store'

// Dev only (`/?estresse`): the "mundo de estresse" from the performance budget
// in CLAUDE.md. Always the same world, so numbers can be compared over time:
// MAX_OBJECTS objects on a grid, half catalog models, half parts and sketches.

const SHAPES: (PartShape | 'sketch')[] = ['block', 'sphere', 'cylinder', 'wedge', 'sketch']
// An "L" outline, like a kid's drawing (unit square, [x, z]).
const SKETCH: SketchPoints = [
  [-0.5, -0.5], [0.5, -0.5], [0.5, 0], [0, 0], [0, 0.5], [-0.5, 0.5],
]
const COLS = 20
const SPACING = 4

/** 100 actors spinning forever: the script part of the budget. */
export function stressScripts(order: string[]): ScriptMap {
  const out: ScriptMap = {}
  for (const id of order.slice(0, 100)) {
    out[id] = [{ id: 's', x: 0, y: 0, blocks: [{ id: 'f', op: 'flag' }, { id: 'v', op: 'forever', body: [{ id: 't', op: 'turnRight', args: { deg: 5 } }] }] }]
  }
  return out
}

export function stressWorld(): { objects: Record<string, SceneObject>; order: string[] } {
  const objects: Record<string, SceneObject> = {}
  const order: string[] = []
  const rows = Math.ceil(MAX_OBJECTS / COLS)
  for (let i = 0; i < MAX_OBJECTS; i++) {
    const x = ((i % COLS) - (COLS - 1) / 2) * SPACING
    const z = (Math.floor(i / COLS) - (rows - 1) / 2) * SPACING
    const rotation: Vec3 = [0, ((i * 37) % 360) * (Math.PI / 180), 0]
    const id = `estresse${i}`
    const half = i >> 1
    if (i % 2 === 0 && MODELS.length) {
      const m = MODELS[half % MODELS.length]
      objects[id] = {
        id, kind: 'model', modelId: m.id, name: m.name, color: '#ffffff',
        position: [x, m.size[1] / 2, z], rotation, scale: [1, 1, 1], anchored: false,
      }
    } else {
      const shape = SHAPES[half % SHAPES.length]
      const scale: Vec3 = shape === 'sketch' ? [2, 1, 2] : [...PART_DEFAULT_SCALE[shape]]
      objects[id] = {
        id, kind: 'part', shape, points: shape === 'sketch' ? SKETCH : undefined, name: 'Estresse',
        color: PALETTE[half % PALETTE.length], position: [x, scale[1] / 2, z], rotation, scale, anchored: false,
      }
    }
    order.push(id)
  }
  return { objects, order }
}
