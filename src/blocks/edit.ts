// Changes to an actor's scripts, as pure functions (the block editor calls
// them; tests check them). Every function returns new arrays: the old ones
// stay as they were, so undo can keep them.

import { isEnd, mapInputs, newBlockId } from './ast'
import type { Block, Script } from './ast'

export type Mouth = 'body' | 'else'

/** A list of blocks: a script's top stack, or the mouth of a C block inside it. */
export interface ListPath {
  script: string
  steps: { i: number; mouth: Mouth }[]
}

/** A place in a list (before block `i`; `i` = length is the end). */
export interface Loc {
  list: ListPath
  i: number
}

export const rootPath = (script: string): ListPath => ({ script, steps: [] })
export const childPath = (p: ListPath, i: number, mouth: Mouth): ListPath => ({
  script: p.script,
  steps: [...p.steps, { i, mouth }],
})

export function getList(scripts: readonly Script[], p: ListPath): Block[] | null {
  let list: Block[] | undefined = scripts.find((s) => s.id === p.script)?.blocks
  for (const st of p.steps) list = list?.[st.i]?.[st.mouth]
  return list ?? null
}

/** Copy of `scripts` with the list at `p` replaced by `fn(list)`. */
function updateList(scripts: readonly Script[], p: ListPath, fn: (l: Block[]) => Block[]): Script[] {
  const rec = (list: Block[], depth: number): Block[] => {
    if (depth === p.steps.length) return fn(list)
    const { i, mouth } = p.steps[depth]
    const copy = list.slice()
    const b = copy[i]
    copy[i] = { ...b, [mouth]: rec(b[mouth] ?? [], depth + 1) }
    return copy
  }
  return scripts.map((s) => (s.id === p.script ? { ...s, blocks: rec(s.blocks, 0) } : s))
}

const dropEmpty = (scripts: Script[]) => scripts.filter((s) => s.blocks.length)

/** Takes block `i` and all below it (dragging from the middle of a stack, like Scratch). */
export function takeFrom(scripts: readonly Script[], at: Loc): { scripts: Script[]; taken: Block[] } {
  const list = getList(scripts, at.list) ?? []
  const taken = list.slice(at.i)
  return { scripts: dropEmpty(updateList(scripts, at.list, (l) => l.slice(0, at.i))), taken }
}

/** Takes only block `i` (the ones below move up). A C block goes with what is inside it. */
export function takeOne(scripts: readonly Script[], at: Loc): { scripts: Script[]; taken: Block | null } {
  const taken = getList(scripts, at.list)?.[at.i] ?? null
  const next = updateList(scripts, at.list, (l) => [...l.slice(0, at.i), ...l.slice(at.i + 1)])
  return { scripts: dropEmpty(next), taken }
}

/** Puts blocks into a list before index `i`. */
export function insertAt(scripts: readonly Script[], at: Loc, blocks: Block[]): Script[] {
  return updateList(scripts, at.list, (l) => [...l.slice(0, at.i), ...blocks, ...l.slice(at.i)])
}

/** A block with a slot: `cond` for the hexagon of if / waitUntil, else an argument name. */
export interface Slot {
  blockId: string
  name: string
}

/** Changes the block with this id, wherever it is; untouched parts stay the same objects. */
function mapBlock(scripts: readonly Script[], id: string, fn: (b: Block) => Block): Script[] {
  const fix = (b: Block): Block => {
    if (b.id === id) return fn(b)
    const inputs = b.inputs && mapInputs(b.inputs, fix)
    const cond = b.cond && fix(b.cond)
    const body = b.body?.map(fix)
    const els = b.else?.map(fix)
    const same = cond === b.cond && sameList(body, b.body) && sameList(els, b.else) && (!inputs || sameList(Object.values(inputs), Object.values(b.inputs!)))
    return same ? b : { ...b, inputs, cond, body, else: els }
  }
  return scripts.map((s) => {
    const blocks = s.blocks.map(fix)
    return sameList(blocks, s.blocks) ? s : { ...s, blocks }
  })
}

/** `b` with its slot holding `input` (null empties it). */
function withInput(b: Block, name: string, input: Block | null): Block {
  if (name === 'cond') return { ...b, cond: input }
  const inputs = { ...b.inputs }
  if (input) inputs[name] = input
  else delete inputs[name]
  return { ...b, inputs: Object.keys(inputs).length ? inputs : undefined }
}

/** Takes the block out of a slot (the typed value under it shows again). */
export function takeInput(scripts: readonly Script[], slot: Slot): { scripts: Script[]; taken: Block | null } {
  let taken: Block | null = null
  const next = mapBlock(scripts, slot.blockId, (b) => {
    taken = (slot.name === 'cond' ? b.cond : b.inputs?.[slot.name]) ?? null
    return withInput(b, slot.name, null)
  })
  return { scripts: next, taken }
}

/** Puts a block in a slot; returns the one that was there (it goes loose). */
export function putInput(scripts: readonly Script[], slot: Slot, input: Block): { scripts: Script[]; displaced: Block | null } {
  let displaced: Block | null = null
  const next = mapBlock(scripts, slot.blockId, (b) => {
    displaced = (slot.name === 'cond' ? b.cond : b.inputs?.[slot.name]) ?? null
    return withInput(b, slot.name, input)
  })
  return { scripts: next, displaced }
}

/** Without every block that uses this variable (it was deleted). Same array if none did. */
export function removeVariable(scripts: Script[], id: string): Script[] {
  let found = false
  const uses = (b: Block) => {
    const yes = b.args?.var === id
    found ||= yes
    return yes
  }
  const one = (b: Block): Block => {
    const inputs = b.inputs && Object.entries(b.inputs).filter(([, input]) => !uses(input)).map(([name, input]) => [name, one(input)] as const)
    return {
      ...b,
      inputs: inputs && (inputs.length ? Object.fromEntries(inputs) : undefined),
      cond: b.cond && (uses(b.cond) ? null : one(b.cond)),
      body: b.body && list(b.body),
      else: b.else && list(b.else),
    }
  }
  const list = (l: Block[]): Block[] => l.filter((b) => !uses(b)).map(one)
  const next = dropEmpty(scripts.map((s) => ({ ...s, blocks: list(s.blocks) })))
  return found ? next : scripts
}

export function addScript(scripts: readonly Script[], x: number, y: number, blocks: Block[]): Script[] {
  return [...scripts, { id: newBlockId(), x: Math.round(x), y: Math.round(y), blocks }]
}

/** Dropping a stack right above a script: they become one script, where the dropped stack is. */
export function prependTo(scripts: readonly Script[], id: string, blocks: Block[], x: number, y: number): Script[] {
  return scripts.map((s) => (s.id === id ? { ...s, x: Math.round(x), y: Math.round(y), blocks: [...blocks, ...s.blocks] } : s))
}

export function moveScript(scripts: readonly Script[], id: string, x: number, y: number): Script[] {
  return scripts.map((s) => (s.id === id ? { ...s, x: Math.round(x), y: Math.round(y) } : s))
}

/** Brings a script to the front (drawn last), like picking it up. */
export function toFront(scripts: readonly Script[], id: string): Script[] {
  const s = scripts.find((x) => x.id === id)
  return s ? [...scripts.filter((x) => x !== s), s] : scripts.slice()
}

/** Changes one argument of the block with this id, wherever it is. */
export function setArg(scripts: readonly Script[], blockId: string, name: string, value: number | string): Script[] {
  return mapBlock(scripts, blockId, (b) => ({ ...b, args: { ...b.args, [name]: value } }))
}

const sameList = (a?: Block[], b?: Block[]) => a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]))

/** Whether a stack can be put in a list before index `i` (nothing below an end block). */
export function canInsert(list: readonly Block[], i: number, blocks: readonly Block[]): boolean {
  if (i > 0 && isEnd(list[i - 1])) return false
  if (i < list.length && isEnd(blocks[blocks.length - 1])) return false
  return true
}

/** Deep copy with new ids (palette blocks, "Duplicar"). */
export function freshCopy(blocks: readonly Block[]): Block[] {
  const one = (b: Block): Block => ({
    ...b,
    id: newBlockId(),
    args: b.args && { ...b.args },
    inputs: b.inputs && mapInputs(b.inputs, one),
    cond: b.cond && one(b.cond),
    body: b.body?.map(one),
    else: b.else?.map(one),
  })
  return blocks.map(one)
}

/** Every message name used in these scripts ("transmita", "quando receber"). */
export function messagesIn(all: Iterable<readonly Script[]>): string[] {
  const out = new Set<string>()
  const walk = (b: Block) => {
    if (b.op === 'broadcast' || b.op === 'broadcastWait' || b.op === 'receive') out.add(String(b.args?.msg))
    b.body?.forEach(walk)
    b.else?.forEach(walk)
  }
  for (const list of all) for (const s of list) s.blocks.forEach(walk)
  return [...out]
}

/** Every object id that blocks point at ("aponte para", "vá para", "câmera segue"). */
export function targetsIn(all: Iterable<readonly Script[]>): string[] {
  const out = new Set<string>()
  const walk = (b: Block) => {
    const t = b.args?.target
    if (typeof t === 'string') out.add(t)
    b.body?.forEach(walk)
    b.else?.forEach(walk)
  }
  for (const list of all) for (const s of list) s.blocks.forEach(walk)
  return [...out]
}
