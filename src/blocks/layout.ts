// Sizes and outlines of blocks, in Scratch's own units (its workspace then
// draws them at 0.675). Numbers and path pieces copied from Scratch 3
// (scratch-blocks), so the shapes match: notch, C mouths, hat, hexagon.

import { OPS, SELF } from './ast'
import type { Block, Op, Script } from './ast'
import { childPath, rootPath } from './edit'
import type { ListPath, Loc, Mouth } from './edit'
import { KEY_NAMES, STOP_NAMES, VIEW } from './specs'
import type { Category } from './specs'
import { t } from '../i18n'
import { LOCALE } from '../i18n'

export const SCALE = 0.675
export const FONT = '500 12pt "Helvetica Neue", "Segoe UI", Helvetica, Arial, sans-serif'

const MIN_H = 48 // stack block row
const BOOL_H = 40
const FIELD_H = 32
const PAD = 8 // left/right padding and gap between pieces
const ARM = 16 // C block wall
const MOUTH_MIN = 24
const BOTTOM_ARM = 24
const ELSE_H = 44 // the "senão" bar
const LOOP_ARM = 32 // repeat/forever: room for the ↻ arrow
const HAT_MIN_W = 100

/** The animal on the hat blocks ("when …"), like Scratch's cat blocks. */
export type Pet = 'cat' | 'dog'
let pet: Pet | null = null
/** Set it before laying out; boxes made earlier keep their shape. */
export function setLayoutPet(p: Pet | null) {
  pet = p
}
/** Room a hat needs above itself, in block units. */
export const hatRoom = () => (pet ? 28 : 20)

/** Top edge of a hat, from (0, 0) to (96, 0). A pet's ears and face are drawn over it (PetFace). */
const HAT = 'c 25,-22 71,-22 96,0'
const NOTCH = 'c 2,0 3,1 4,2 l 4,4 c 1,1 2,2 4,2 h 12 c 2,0 3,-1 4,-2 l 4,-4 c 1,-1 2,-2 4,-2'
const NOTCH_BACK = 'c -2,0 -3,1 -4,2 l -4,4 c -1,1 -2,2 -4,2 h -12 c -2,0 -3,-1 -4,-2 l -4,-4 c -1,-1 -2,-2 -4,-2'
/** x where the notch starts, its width. */
const NOTCH_X = 12
const NOTCH_W = 36

let ctx: CanvasRenderingContext2D | null = null
const widths = new Map<string, number>()
export function textWidth(s: string): number {
  let w = widths.get(s)
  if (w === undefined) {
    ctx ??= document.createElement('canvas').getContext('2d')
    if (ctx) ctx.font = FONT
    w = ctx ? ctx.measureText(s).width : s.length * 9
    widths.set(s, w)
  }
  return w
}

export type FieldKind = 'num' | 'text' | 'menu' | 'color'

/** One piece of a block's row. x is from the block's left; y is the row's middle. */
export type Piece =
  | { kind: 'label'; x: number; w: number; text: string }
  | { kind: 'flag'; x: number; w: number }
  | { kind: 'field'; x: number; w: number; field: FieldKind; arg: string; text: string; value: number | string; bad?: boolean }
  | { kind: 'cond'; x: number; w: number; h: number; box: BlockBox | null }

export interface Row {
  y: number
  h: number
  pieces: Piece[]
}

export interface BlockBox {
  block: Block
  /** Where it sits: its list and index (for dragging it out). */
  loc: Loc
  x: number
  y: number
  w: number
  /** Height without the bottom tab. */
  h: number
  cat: Category
  rows: Row[]
  mouths: { y: number; h: number; list: ListPath; boxes: BlockBox[] }[]
  path: string
  /** Hat blocks only. */
  pet?: Pet
}

export interface ScriptBox {
  script: Script
  boxes: BlockBox[]
  w: number
  h: number
}

/** Names for what a field shows. `objName` looks up an object's name (null if it was deleted). */
export interface Names {
  objName: (id: string) => string | null
  /** The field being typed in: it shows this text, and the block grows with it. */
  draft?: { blockId: string; arg: string; text: string }
}

const fmt = (n: number) => n.toLocaleString(LOCALE, { maximumFractionDigits: 3, useGrouping: false })

function fieldOf(op: Op, arg: string, value: number | string, names: Names): { field: FieldKind; text: string; bad?: boolean } {
  const kind = (OPS[op] as { args?: Record<string, string> }).args?.[arg]
  switch (kind) {
    case 'num':
      return { field: 'num', text: fmt(value as number) }
    case 'text':
      return { field: 'text', text: String(value) }
    case 'color':
      return { field: 'color', text: '' }
    case 'key':
      return { field: 'menu', text: KEY_NAMES[value as string]?.() ?? String(value).toUpperCase() }
    case 'stop':
      return { field: 'menu', text: STOP_NAMES[value as string]?.() ?? String(value) }
    case 'target': {
      if (value === SELF) return { field: 'menu', text: t('este objeto') }
      const name = names.objName(value as string)
      return name === null ? { field: 'menu', text: '?', bad: true } : { field: 'menu', text: name }
    }
    default: // axis, msg
      return { field: 'menu', text: String(value) }
  }
}

export function fieldWidth(f: FieldKind, text: string): number {
  if (f === 'color') return 40
  const tw = textWidth(text)
  if (f === 'menu') return Math.max(40, tw + 12 + 24) // text + ▾
  return Math.max(40, tw + 22)
}

/** Lays out one row of a label like "mova {steps} passos"; returns pieces and size. */
function layoutRow(label: string, b: Block, names: Names, path: ListPath, i: number, startX: number) {
  const pieces: Piece[] = []
  let x = startX
  let h = MIN_H
  for (const tok of label.split(/(\{\w+\})/)) {
    const text = tok.trim()
    if (!text) continue
    const m = /^\{(\w+)\}$/.exec(text)
    if (!m) {
      const w = textWidth(text)
      pieces.push({ kind: 'label', x, w, text })
      x += w + PAD
    } else if (m[1] === 'flag') {
      pieces.push({ kind: 'flag', x, w: 24 })
      x += 24 + PAD
    } else if (m[1] === 'cond') {
      const box = b.cond ? layoutBlock(b.cond, names, { list: path, i }, 0, 0) : null
      const w = box ? box.w : 48
      const ch = box ? box.h : FIELD_H
      pieces.push({ kind: 'cond', x, w, h: ch, box })
      h = Math.max(h, ch + 16)
      x += w + PAD
    } else {
      const value = b.args?.[m[1]] ?? ''
      const f = fieldOf(b.op, m[1], value, names)
      if (names.draft?.blockId === b.id && names.draft.arg === m[1]) f.text = names.draft.text
      const w = fieldWidth(f.field, f.text)
      pieces.push({ kind: 'field', x, w, arg: m[1], value, ...f })
      x += w + PAD
    }
  }
  return { pieces, w: x, h }
}

function layoutList(list: Block[], names: Names, path: ListPath, x: number, y: number): { boxes: BlockBox[]; h: number; w: number } {
  const boxes: BlockBox[] = []
  let cy = y
  let w = 0
  list.forEach((b, i) => {
    const box = layoutBlock(b, names, { list: path, i }, x, cy)
    boxes.push(box)
    cy += box.h
    w = Math.max(w, box.w)
  })
  return { boxes, h: cy - y, w }
}

/** Lays out a block (and everything inside it) with its top-left at (x, y). */
export function layoutBlock(b: Block, names: Names, loc: Loc, x: number, y: number): BlockBox {
  const spec = OPS[b.op] as { shape: string; else?: true }
  const view = VIEW[b.op]
  const cat = view.cat
  const shape = spec.shape
  const bool = shape === 'bool'
  const row = layoutRow(view.label(), b, names, loc.list, loc.i, bool ? 20 : PAD)
  const rowH = bool ? Math.max(BOOL_H, row.h - 8) : row.h
  let w = bool ? row.w - PAD + 20 : Math.max(row.w, shape === 'hat' ? HAT_MIN_W : 64)
  if (shape === 'c') w = Math.max(w, 160)
  const rows: Row[] = [{ y: rowH / 2, h: rowH, pieces: row.pieces }]
  const mouths: BlockBox['mouths'] = []
  let h = rowH

  if (shape === 'c') {
    const listPath = (m: Mouth) => childPath(loc.list, loc.i, m)
    const mouth = (m: Mouth) => {
      const inner = layoutList(b[m] ?? [], names, listPath(m), x + ARM, y + h)
      const mh = Math.max(MOUTH_MIN, inner.h)
      mouths.push({ y: h, h: mh, list: listPath(m), boxes: inner.boxes })
      h += mh
    }
    mouth('body')
    if (spec.else) {
      const r2 = layoutRow(view.label2!(), b, names, loc.list, loc.i, PAD)
      // Taller than a plain arm: the tab of the block above hangs 8px into it.
      rows.push({ y: h + ELSE_H / 2 + 3, h: ELSE_H, pieces: r2.pieces })
      h += ELSE_H
      mouth('else')
    }
    h += b.op === 'repeat' || b.op === 'forever' ? LOOP_ARM : BOTTOM_ARM
  }

  const box: BlockBox = { block: b, loc, x, y, w, h, cat, rows, mouths, path: '' }
  if (shape === 'hat' && pet) box.pet = pet
  box.path = outline(box, shape, b.op === 'forever' || (b.op === 'stop' && b.args?.what !== 'others'))
  return box
}

function outline(box: BlockBox, shape: string, end: boolean): string {
  const { w, h } = box
  if (shape === 'bool') {
    const r = h / 2
    return `m ${r},0 h ${w - 2 * r} l ${r},${r} l ${-r},${r} h ${-(w - 2 * r)} l ${-r},${-r} z`
  }
  const run = w - 4 - 8 - NOTCH_W - 4
  let d = shape === 'hat' ? `m 0,0 ${HAT} H ${w - 4} a 4 4 0 0,1 4,4` : `m 0,4 a 4 4 0 0,1 4,-4 h 8 ${NOTCH} h ${run} a 4 4 0 0,1 4,4`
  // Right side, with the C mouths.
  for (const m of box.mouths) {
    d += ` V ${m.y - 4} a 4 4 0 0,1 -4,4 H ${ARM + NOTCH_X + NOTCH_W} ${NOTCH_BACK} h -8 a 4 4 0 0,0 -4,4`
    d += ` v ${m.h - 8} a 4 4 0 0,0 4,4 h 8 ${NOTCH} H ${w - 4} a 4 4 0 0,1 4,4`
  }
  d += ` V ${h - 4} a 4 4 0 0,1 -4,4`
  // Bottom: a tab below, unless nothing can attach there.
  d += end || shape === 'cap' ? ` H 4` : ` H ${NOTCH_X + NOTCH_W} ${NOTCH_BACK} h -8`
  d += ` a 4 4 0 0,1 -4,-4 z`
  return d
}

export function layoutScript(s: Script, names: Names): ScriptBox {
  const list = layoutList(s.blocks, names, rootPath(s.id), 0, 0)
  return { script: s, boxes: list.boxes, w: list.w, h: list.h + 8 }
}

/** Where blocks can snap, in the script's coordinates (see Editor's drag). */
export interface Spot {
  /** Stack spots: put the dragged stack at `loc`. */
  loc: Loc
  x: number
  y: number
  /** 'cond': the hexagon slot of the block at `loc` (for hexagon blocks). */
  kind: 'stack' | 'cond'
  /** Spot above a script's first block (the dragged stack goes on top). */
  top?: boolean
}

/** Every snapping spot of a laid-out script (absolute, in workspace units). */
export function spotsOf(sb: ScriptBox): Spot[] {
  const out: Spot[] = []
  const { x: ox, y: oy } = sb.script
  const list = (boxes: BlockBox[], path: ListPath, x0: number, y0: number) => {
    boxes.forEach((bx, i) => {
      out.push({ kind: 'stack', loc: { list: path, i }, x: ox + bx.x, y: oy + bx.y, top: i === 0 && !path.steps.length })
      bx.mouths.forEach((m) => list(m.boxes, m.list, bx.x + ARM, bx.y + m.y))
      const c = bx.rows[0].pieces.find((p) => p.kind === 'cond')
      if (c) out.push({ kind: 'cond', loc: { list: path, i }, x: ox + bx.x + c.x, y: oy + bx.y + bx.rows[0].y })
    })
    const last = boxes[boxes.length - 1]
    out.push({ kind: 'stack', loc: { list: path, i: boxes.length }, x: ox + (last ? last.x : x0), y: oy + (last ? last.y + last.h : y0) })
  }
  // A loose hexagon takes no stack blocks; only its own slot-less self is there.
  if (sb.boxes[0]?.block && OPS[sb.boxes[0].block.op].shape === 'bool') return out
  list(sb.boxes, rootPath(sb.script.id), 0, 0)
  return out
}

