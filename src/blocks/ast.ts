// Scratch-style scripts: the saved format, independent of the block editor
// (so the editor can be swapped, e.g. for Blockly, without touching saved
// worlds or the runtime). Loaded at startup because saving/opening a world
// needs it: keep it small (no labels, no layout: those live in the editor chunk).
//
// One actor (any SceneObject) has a list of scripts; a script is a stack of
// blocks lying at (x, y) in the code area. The first block may be a hat
// ("quando ▶ for clicado"), like Scratch, or not (a loose stack, never run).

import { BLOCKS_PER_ACTOR_MAX, MAX_VARIABLES } from '../config'

/**
 * Argument kinds. 'num', 'text' and 'any' hold a typed value that a reporter
 * block can cover (`inputs`); 'bool' is a hexagon slot with no typed value.
 */
type ArgKind = 'num' | 'text' | 'any' | 'bool' | 'var' | 'key' | 'target' | 'msg' | 'color' | 'axis' | 'stop'

/**
 * hat: starts a script; stack: a normal block; cap: nothing goes below it;
 * c: has `body` (and `else` for ifElse); bool: hexagon, fits in `cond` slots
 * and in inputs; round: a value, fits in number and text inputs.
 */
type Shape = 'hat' | 'stack' | 'cap' | 'c' | 'bool' | 'round'

interface OpSpec {
  shape: Shape
  args?: Record<string, ArgKind>
  /** Has a hexagon slot (if, ifElse, waitUntil). */
  cond?: true
  /** ifElse: a second mouth. */
  else?: true
  /** Nothing attaches below (forever). */
  end?: true
}

export const OPS = {
  // Eventos
  flag: { shape: 'hat' },
  key: { shape: 'hat', args: { key: 'key' } },
  clicked: { shape: 'hat' },
  receive: { shape: 'hat', args: { msg: 'msg' } },
  broadcast: { shape: 'stack', args: { msg: 'msg' } },
  broadcastWait: { shape: 'stack', args: { msg: 'msg' } },
  // Controle
  wait: { shape: 'stack', args: { secs: 'num' } },
  repeat: { shape: 'c', args: { times: 'num' } },
  forever: { shape: 'c', end: true },
  if: { shape: 'c', cond: true },
  ifElse: { shape: 'c', cond: true, else: true },
  waitUntil: { shape: 'stack', cond: true },
  stop: { shape: 'cap', args: { what: 'stop' } },
  keyPressed: { shape: 'bool', args: { key: 'key' } },
  // Operadores
  add: { shape: 'round', args: { a: 'num', b: 'num' } },
  sub: { shape: 'round', args: { a: 'num', b: 'num' } },
  mul: { shape: 'round', args: { a: 'num', b: 'num' } },
  div: { shape: 'round', args: { a: 'num', b: 'num' } },
  random: { shape: 'round', args: { from: 'num', to: 'num' } },
  round: { shape: 'round', args: { a: 'num' } },
  join: { shape: 'round', args: { a: 'text', b: 'text' } },
  lt: { shape: 'bool', args: { a: 'any', b: 'any' } },
  eq: { shape: 'bool', args: { a: 'any', b: 'any' } },
  gt: { shape: 'bool', args: { a: 'any', b: 'any' } },
  and: { shape: 'bool', args: { a: 'bool', b: 'bool' } },
  or: { shape: 'bool', args: { a: 'bool', b: 'bool' } },
  not: { shape: 'bool', args: { a: 'bool' } },
  // Variáveis
  variable: { shape: 'round', args: { var: 'var' } },
  setVar: { shape: 'stack', args: { var: 'var', value: 'any' } },
  changeVar: { shape: 'stack', args: { var: 'var', by: 'num' } },
  showVar: { shape: 'stack', args: { var: 'var' } },
  hideVar: { shape: 'stack', args: { var: 'var' } },
  // Movimento
  move: { shape: 'stack', args: { steps: 'num' } },
  rise: { shape: 'stack', args: { steps: 'num' } },
  turnRight: { shape: 'stack', args: { deg: 'num' } },
  turnLeft: { shape: 'stack', args: { deg: 'num' } },
  turnAxis: { shape: 'stack', args: { axis: 'axis', deg: 'num' } },
  setRotation: { shape: 'stack', args: { axis: 'axis', deg: 'num' } },
  pointDir: { shape: 'stack', args: { deg: 'num' } },
  pointTo: { shape: 'stack', args: { target: 'target' } },
  goTo: { shape: 'stack', args: { x: 'num', y: 'num', z: 'num' } },
  goToObj: { shape: 'stack', args: { target: 'target' } },
  glide: { shape: 'stack', args: { secs: 'num', x: 'num', y: 'num', z: 'num' } },
  changeBy: { shape: 'stack', args: { axis: 'axis', by: 'num' } },
  setTo: { shape: 'stack', args: { axis: 'axis', to: 'num' } },
  camFollow: { shape: 'stack', args: { target: 'target' } },
  camFree: { shape: 'stack' },
  // Aparência
  sayFor: { shape: 'stack', args: { text: 'text', secs: 'num' } },
  say: { shape: 'stack', args: { text: 'text' } },
  thinkFor: { shape: 'stack', args: { text: 'text', secs: 'num' } },
  think: { shape: 'stack', args: { text: 'text' } },
  setColor: { shape: 'stack', args: { color: 'color' } },
  setSize: { shape: 'stack', args: { pct: 'num' } },
  changeSize: { shape: 'stack', args: { by: 'num' } },
  show: { shape: 'stack' },
  hide: { shape: 'stack' },
} satisfies Record<string, OpSpec>

export type Op = keyof typeof OPS
export const opSpec = (op: Op): OpSpec => OPS[op]

export interface Block {
  id: string
  op: Op
  args?: Record<string, number | string>
  /** Hexagon slot (if, ifElse, waitUntil): a `bool` block, or empty. */
  cond?: Block | null
  /** Reporter blocks covering arguments, by name. The typed value stays in `args`. */
  inputs?: Record<string, Block>
  /** Mouth of a C block. */
  body?: Block[]
  /** Second mouth (ifElse). */
  else?: Block[]
}

/** A variable "para todos": one value for the whole world, kept between runs like in Scratch. */
export interface Variable {
  id: string
  name: string
  value: number | string
  /** Its label is on the screen. */
  visible: boolean
}

export interface Script {
  id: string
  x: number
  y: number
  blocks: Block[]
}

/** "este objeto": the actor running the script (so copies point to themselves). */
export const SELF = 'self'
export const STOP_OPTIONS = ['all', 'this', 'others'] as const
export const AXES = ['x', 'y', 'z'] as const
/** Keys a block can wait for (`any` = qualquer tecla). */
export const KEYS = [
  'space', 'up', 'down', 'left', 'right', 'any',
  ...'abcdefghijklmnopqrstuvwxyz0123456789'.split(''),
] as const

export const TEXT_MAX = 200
export const VAR_NAME_MAX = 30
const MSG_MAX = 40
const NUM_MAX = 1e6
const DEPTH_MAX = 24
const ID = /^[a-z0-9_-]{1,64}$/i

export const newBlockId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

function validArg(kind: ArgKind, v: unknown): number | string | undefined {
  switch (kind) {
    case 'num':
      // '' is a blank operator field (counts as 0 when it runs).
      if (v === '') return v
      return isNum(v) ? Math.min(Math.max(v, -NUM_MAX), NUM_MAX) : undefined
    case 'text':
      return typeof v === 'string' ? v.slice(0, TEXT_MAX) : undefined
    case 'any':
      return validArg('num', v) ?? validArg('text', v)
    case 'bool':
      return undefined
    case 'var':
      return typeof v === 'string' && ID.test(v) ? v : undefined
    case 'msg':
      return typeof v === 'string' && v.trim() ? v.trim().slice(0, MSG_MAX) : undefined
    case 'key':
      return (KEYS as readonly string[]).includes(v as string) ? (v as string) : undefined
    case 'target':
      return typeof v === 'string' && (v === SELF || ID.test(v)) ? v : undefined
    case 'color':
      return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined
    case 'axis':
      return (AXES as readonly string[]).includes(v as string) ? (v as string) : undefined
    case 'stop':
      return (STOP_OPTIONS as readonly string[]).includes(v as string) ? (v as string) : undefined
  }
}

/**
 * Nothing can go below this block: cap blocks, "sempre", and "pare" (except
 * "pare outros scripts", which goes on, like Scratch).
 */
export function isEnd(b: Block): boolean {
  const spec = opSpec(b.op)
  if (b.op === 'stop') return b.args?.what !== 'others'
  return spec.shape === 'cap' || !!spec.end
}

/** Default argument values, used when a saved value is missing or bad. */
const DEFAULT: Record<Exclude<ArgKind, 'bool'>, number | string> = {
  num: 0, text: '', any: 0, var: '', msg: 'mensagem1', key: 'space', target: SELF, color: '#a3a2a5', axis: 'x', stop: 'all',
}

interface Budget {
  left: number
}

/** 'value' is what fits in a number or text input: round or hexagon. */
type Want = 'stack' | 'bool' | 'value'

function parseBlock(raw: unknown, depth: number, budget: Budget, want: Want): Block | null {
  if (!isObj(raw) || depth > DEPTH_MAX || budget.left <= 0) return null
  const op = raw.op
  if (typeof op !== 'string' || !Object.hasOwn(OPS, op)) return null
  const spec = opSpec(op as Op)
  const got: Want = spec.shape === 'bool' ? 'bool' : spec.shape === 'round' ? 'value' : 'stack'
  if (got !== want && !(want === 'value' && got === 'bool')) return null
  budget.left--
  const b: Block = { id: typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : newBlockId(), op: op as Op }
  if (spec.args) {
    const src = isObj(raw.args) ? raw.args : {}
    b.args = {}
    const plugged = isObj(raw.inputs) ? raw.inputs : {}
    for (const [name, kind] of Object.entries(spec.args)) {
      if (kind !== 'bool') b.args[name] = validArg(kind, src[name]) ?? DEFAULT[kind]
      if (kind !== 'num' && kind !== 'text' && kind !== 'any' && kind !== 'bool') continue
      const input = parseBlock(plugged[name], depth + 1, budget, kind === 'bool' ? 'bool' : 'value')
      if (input) (b.inputs ??= {})[name] = input
    }
  }
  if (spec.cond) b.cond = parseBlock(raw.cond, depth + 1, budget, 'bool')
  if (spec.shape === 'c') b.body = parseStack(raw.body, depth + 1, budget)
  if (spec.else) b.else = parseStack(raw.else, depth + 1, budget)
  return b
}

function parseStack(raw: unknown, depth: number, budget: Budget): Block[] {
  if (!Array.isArray(raw)) return []
  const out: Block[] = []
  for (const r of raw) {
    const b = parseBlock(r, depth, budget, 'stack')
    if (!b) continue
    // A hat only at the top of a script; nothing under a cap.
    if (opSpec(b.op).shape === 'hat' && (depth > 0 || out.length)) continue
    out.push(b)
    if (isEnd(b)) break
  }
  return out
}

/**
 * Validates untrusted scripts (from a file or the autosave). Bad blocks are
 * dropped, never the whole actor; at most BLOCKS_PER_ACTOR_MAX blocks are kept.
 */
export function parseScripts(raw: unknown): Script[] {
  if (!Array.isArray(raw)) return []
  const budget = { left: BLOCKS_PER_ACTOR_MAX }
  const out: Script[] = []
  const ids = new Set<string>()
  for (const r of raw) {
    if (!isObj(r)) continue
    // A loose hexagon or round block lying in the code area is a script of its own (like Scratch).
    const first = Array.isArray(r.blocks) ? r.blocks[0] : null
    const shape = isObj(first) && typeof first.op === 'string' && Object.hasOwn(OPS, first.op) ? opSpec(first.op as Op).shape : null
    const lone = shape === 'bool' || shape === 'round' ? parseBlock(first, 0, budget, shape === 'bool' ? 'bool' : 'value') : null
    const blocks = lone ? [lone] : parseStack(r.blocks, 0, budget)
    if (!blocks.length) continue
    let id = typeof r.id === 'string' && ID.test(r.id) ? r.id : newBlockId()
    if (ids.has(id)) id = newBlockId()
    ids.add(id)
    out.push({ id, x: isNum(r.x) ? Math.round(r.x) : 0, y: isNum(r.y) ? Math.round(r.y) : 0, blocks })
  }
  return out
}

/** Validates untrusted variables. Bad entries are dropped. */
export function parseVariables(raw: unknown): Variable[] {
  if (!Array.isArray(raw)) return []
  const out: Variable[] = []
  for (const r of raw) {
    if (out.length >= MAX_VARIABLES) break
    if (!isObj(r) || typeof r.id !== 'string' || !ID.test(r.id) || out.some((v) => v.id === r.id)) continue
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, VAR_NAME_MAX) : ''
    if (!name) continue
    out.push({ id: r.id, name, value: validArg('any', r.value) ?? 0, visible: r.visible !== false })
  }
  return out
}

/** The same record with every plugged block replaced by `fn(block)`. */
export const mapInputs = (inputs: Record<string, Block>, fn: (b: Block) => Block): Record<string, Block> =>
  Object.fromEntries(Object.entries(inputs).map(([name, b]) => [name, fn(b)]))

/** Every block in a list of scripts, nested ones included. */
export function countBlocks(scripts: readonly Script[]): number {
  let n = 0
  const walk = (b: Block | null | undefined) => {
    if (!b) return
    n++
    walk(b.cond)
    if (b.inputs) Object.values(b.inputs).forEach(walk)
    b.body?.forEach(walk)
    b.else?.forEach(walk)
  }
  for (const s of scripts) s.blocks.forEach(walk)
  return n
}

/** Deep copy with fresh ids (duplicating an actor). `self` stays `self`, so the copy runs on itself. */
export function cloneScripts(scripts: readonly Script[]): Script[] {
  const block = (b: Block): Block => ({
    ...b,
    id: newBlockId(),
    args: b.args && { ...b.args },
    inputs: b.inputs && mapInputs(b.inputs, block),
    cond: b.cond && block(b.cond),
    body: b.body?.map(block),
    else: b.else?.map(block),
  })
  return scripts.map((s) => ({ ...s, id: newBlockId(), blocks: s.blocks.map(block) }))
}
