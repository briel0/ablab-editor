import { MAX_OBJECTS } from '../config'
import { MODEL_BY_ID } from '../catalog/catalog'
import type { SceneObject, ScriptMap, Vec3 } from '../store'

// Dev only (`/?estresse`): the "mundo de estresse" from the performance budget
// in CLAUDE.md. Always the same world, so numbers can be compared over time.
// The real bad case: MAX_OBJECTS catalog models, half of them the heaviest in
// triangles and half the ones with the most colors (3 to 5 draw calls each if
// mergeParts.ts ever stops merging them).

const HEAVY = [
  'ambulancia', 'bombeiros', 'caminhao-de-entrega', 'policia', 'carro-esporte',
  'caminhao', 'van', 'taxi', 'casa-4', 'trator',
]
const MANY_COLORS = [
  'fogao', 'banheira', 'cama', 'geladeira', 'vaso-sanitario',
  'ponte', 'parede-janela', 'parede-porta', 'placa', 'parede',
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
    const list = i % 2 ? MANY_COLORS : HEAVY
    const m = MODEL_BY_ID.get(list[(i >> 1) % list.length])!
    objects[id] = {
      id, kind: 'model', modelId: m.id, name: m.name, color: '#ffffff',
      position: [x, m.size[1] / 2, z], rotation, scale: [1, 1, 1], anchored: false,
    }
    order.push(id)
  }
  return { objects, order }
}
