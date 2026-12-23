import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { SceneObject } from '../../store'
import { BLOCK_HISTORY_LIMIT, BLOCKS_PER_ACTOR_MAX, MAX_VARIABLES } from '../../config'
import { setCodeHistory } from '../../actions'
import { t } from '../../i18n'
import { AXES, countBlocks, isEnd, KEYS, opSpec, SELF, STOP_OPTIONS } from '../ast'
import type { Block, Op, Script, Variable } from '../ast'
import {
  addScript, freshCopy, getList, insertAt, messagesIn, moveScript, prependTo, putInput, setArg, takeFrom,
  takeInput, takeOne, targetsIn, toFront, canInsert, removeVariable,
} from '../edit'
import type { Loc, Slot } from '../edit'
import { pickSlot } from '../snap'
import { fieldWidth, hatRoom, layoutBlock, layoutScript, SCALE, setLayoutPet, spotsOf, textWidth } from '../layout'
import type { BlockBox, Names, Pet, ScriptBox, SlotSpot, Spot } from '../layout'
import { CATEGORIES, KEY_NAMES, PALETTE, paletteBlock, STOP_NAMES } from '../specs'
import type { Category } from '../specs'
import { BlockShape, GHOST, StackView } from './BlockView'
import ColorPicker from './ColorPicker'
import VariableDialog from './VariableDialog'
import type { VariableAsk } from './VariableDialog'
import './code.css'

// The Programar tab: categories, palette (flyout) and the actor's code area,
// like Scratch 3. Blocks are SVG drawn from the saved format (../ast.ts).
// While dragging, the stack follows the mouse through a ref (no React render
// per mouse move); React renders only when the snap target changes.

const EMPTY: Script[] = []
const SNAP = 48 // Scratch's snap radius, in block units
const EDGE = 36 // px from the code area's edge where dragging scrolls it
/** Margin before script (0, 0), in block units: room for the title and a hat's bump. */
const OX = 16
const OY = 64
const HOME = { x: 0, y: 0, zoom: 1 }
// Scratch's limits: block scale from 0.25 to 4 (SCALE, the normal one, is 0.675).
const ZOOM_MIN = 0.25 / SCALE
const ZOOM_MAX = 4 / SCALE

/** The view that shows the actor's blocks in the top-left corner: where the
 *  area opens and where "=" goes back to (the area has no edges to get lost in). */
function homeOf(actorId: string | null, zoom = 1) {
  const list = (actorId && useStore.getState().scripts[actorId]) || []
  if (!list.length) return { ...HOME, zoom }
  const k = SCALE * zoom
  return { x: -Math.min(...list.map((s) => s.x)) * k, y: -Math.min(...list.map((s) => s.y)) * k, zoom }
}

// ---- undo per actor (kept while the page is open) ----
const histories = new Map<string, { past: Script[][]; future: Script[][] }>()
const historyOf = (id: string) => {
  let h = histories.get(id)
  if (!h) histories.set(id, (h = { past: [], future: [] }))
  return h
}
function syncCanUndo(id: string | null) {
  const h = id ? histories.get(id) : null
  useStore.setState({ codeCanUndo: !!h?.past.length, codeCanRedo: !!h?.future.length })
}
// Grudar / Soltar moved blocks between actors: old steps would undo into the wrong one.
useStore.subscribe((s, prev) => {
  if (s.ownerRev === prev.ownerRev) return
  histories.clear()
  syncCanUndo(s.selectedId)
})
function commit(id: string, next: Script[]) {
  const s = useStore.getState()
  if (!s.objects[id]) return
  const h = historyOf(id)
  h.past.push(s.scripts[id] ?? EMPTY)
  if (h.past.length > BLOCK_HISTORY_LIMIT) h.past.shift()
  h.future = []
  s.setScripts(id, next)
  syncCanUndo(id)
}
function step(id: string | null, back: boolean) {
  if (!id) return
  const s = useStore.getState()
  const h = historyOf(id)
  const from = back ? h.past : h.future
  const to = back ? h.future : h.past
  const prev = from.pop()
  if (!prev) return
  to.push(s.scripts[id] ?? EMPTY)
  s.setScripts(id, prev)
  syncCanUndo(id)
}

const objName = (id: string) => useStore.getState().objects[id]?.name ?? null
const varName = (id: string) => useStore.getState().variables.find((v) => v.id === id)?.name ?? null
const NAMES: Names = { objName, varName }

/** Every actor's blocks without the ones that use a variable. */
const withoutVariable = (id: string) =>
  Object.fromEntries(
    Object.entries(useStore.getState().scripts)
      .map(([actor, list]) => [actor, removeVariable(list, id)] as const)
      .filter(([, list]) => list.length),
  )

/** How many blocks deleting this variable takes with it. */
function blocksUsing(id: string) {
  const total = (m: Record<string, Script[]>) => Object.values(m).reduce((n, list) => n + countBlocks(list), 0)
  return total(useStore.getState().scripts) - total(withoutVariable(id))
}

/** Deletes a variable and its blocks, from the undo steps too: they must not come back broken. */
function deleteVariable(id: string) {
  const scripts = withoutVariable(id)
  for (const [actor, h] of histories) {
    const clean = (steps: Script[][], now: Script[]) => {
      const out = steps.map((s) => removeVariable(s, id))
      // A step that no longer changes anything would look like a dead button.
      return out.filter((s, i) => JSON.stringify(s) !== JSON.stringify(out[i + 1] ?? now))
    }
    h.past = clean(h.past, scripts[actor] ?? EMPTY)
    h.future = clean(h.future, scripts[actor] ?? EMPTY)
  }
  const s = useStore.getState()
  useStore.setState({ scripts, variables: s.variables.filter((v) => v.id !== id) })
  syncCanUndo(s.selectedId)
}

const askNewVariable = (open: (a: VariableAsk) => void) => {
  if (useStore.getState().variables.length >= MAX_VARIABLES)
    return useStore.getState().showToast(t('Já tem {n} variáveis! Apague alguma para criar outra.', { n: MAX_VARIABLES }))
  open({ kind: 'new' })
}

/** Where something was grabbed. */
type Grab =
  | { from: 'palette'; block: Block }
  | { from: 'ws'; loc: Loc; slot?: Slot; scriptId: string; blockId: string }

interface Drag {
  blocks: Block[]
  /** 'stack' snaps between blocks; the others go into slots. */
  shape: 'stack' | 'bool' | 'value'
  /** Grab point inside the stack, in block units. */
  dx: number
  dy: number
  w: number
  h: number
  fromWs: boolean
  /** The actor's scripts without the dragged blocks. */
  rest: Script[]
  spots: (Spot | SlotSpot)[]
}

type Target = Spot | SlotSpot | null

const sameTarget = (a: Target, b: Target) =>
  a === b ||
  (a?.kind === 'stack' && b?.kind === 'stack' && a.loc === b.loc) ||
  (a?.kind === 'slot' && b?.kind === 'slot' && a.slot === b.slot)

interface Menu {
  x: number
  y: number
  items: { label: ReactNode; on: () => void; disabled?: boolean }[]
  /** A color field: the picker shows instead of the items. */
  color?: { value: string; set: (hex: string) => void }
}

interface Edit {
  blockId: string
  arg: string
  kind: 'num' | 'text'
  value: string
  x: number
  y: number
  /** Screen pixels per block unit when it opened (zooming closes it). */
  k: number
  cat: Category
}

function blockCount(blocks: readonly Block[]) {
  return countBlocks([{ id: '', x: 0, y: 0, blocks: blocks as Block[] }])
}

const CONTRAST_KEY = 'ablab:blocks-contrast'
function readContrast() {
  try {
    return localStorage.getItem(CONTRAST_KEY) === '1'
  } catch {
    return false
  }
}

const PET_KEY = 'ablab:blocks-pet'
function readPet(): Pet | null {
  try {
    const p = localStorage.getItem(PET_KEY)
    return p === 'cat' || p === 'dog' ? p : null
  } catch {
    return null
  }
}
const PETS: { id: Pet | null; name: () => string }[] = [
  { id: null, name: () => t('Sem bichinho') },
  { id: 'cat', name: () => '🐱 ' + t('Gatinho') },
  { id: 'dog', name: () => '🐶 ' + t('Cachorrinho') },
]

export default function CodeEditor() {
  const [pet, setPet] = useState(readPet)
  const [petMenu, setPetMenu] = useState(false)
  // Before the layouts below; they list `pet` to be redone when it changes.
  setLayoutPet(pet)
  const choosePet = (p: Pet | null) => {
    setPet(p)
    setPetMenu(false)
    try {
      localStorage.setItem(PET_KEY, p ?? '')
    } catch {
      // Storage blocked: the choice lasts until the editor closes.
    }
  }
  // High contrast is only a class on the editor: CSS does the rest.
  const [contrast, setContrast] = useState(readContrast)
  const toggleContrast = () => {
    setContrast(!contrast)
    try {
      localStorage.setItem(CONTRAST_KEY, contrast ? '' : '1')
    } catch {
      // Storage blocked: the choice lasts until the editor closes.
    }
  }
  const actorId = useStore((s) => s.selectedId)
  const actor = useStore((s) => (s.selectedId ? s.objects[s.selectedId] : null))
  const saved = useStore((s) => (s.selectedId ? s.scripts[s.selectedId] : undefined)) ?? EMPTY
  // Object names show in "aponte para [Casa]": re-layout when the world changes.
  const objects = useStore((s) => s.objects)
  const variables = useStore((s) => s.variables)
  const [ask, setAsk] = useState<VariableAsk | null>(null)
  const variableMenu = (id: string) => [
    { label: t('Renomear variável'), on: () => setAsk({ kind: 'rename', id }) },
    { label: t('Apagar variável'), on: () => setAsk({ kind: 'delete', id, blocks: blocksUsing(id) }) },
  ]

  const [drag, setDrag] = useState<Drag | null>(null)
  const [target, setTarget] = useState<Target>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [edit, setEdit] = useState<Edit | null>(null)
  const ws = useRef<HTMLDivElement>(null)
  // + − = of the code area (the palette keeps its size, like Scratch).
  // The view (like Scratch): wheel and dragging the background move it,
  // Ctrl+wheel and + − zoom. The ref is what event handlers read.
  // Not React state: panning fires on every mouse move, and re-rendering up to
  // 150 blocks each time is too slow on school PCs. paint() writes it to the DOM.
  const viewRef = useRef(HOME)
  const world = useRef<SVGGElement>(null)
  const scaleNow = () => SCALE * viewRef.current.zoom
  const paint = useCallback(() => {
    const v = viewRef.current
    world.current?.setAttribute('transform', `translate(${v.x},${v.y}) scale(${SCALE * v.zoom}) translate(${OX},${OY})`)
    const style = ws.current!.style
    style.backgroundPosition = `${v.x}px ${v.y}px`
    style.backgroundSize = `${27 * v.zoom}px ${27 * v.zoom}px`
  }, [])
  const look = useCallback((next: typeof HOME) => {
    viewRef.current = next
    paint()
  }, [paint])
  // Opening, or another actor: back to the start of the area (zoom stays).
  useLayoutEffect(() => look(homeOf(actorId, viewRef.current.zoom)), [actorId, look])
  const pan = useCallback((dx: number, dy: number) => {
    const v = viewRef.current
    look({ ...v, x: v.x + dx, y: v.y + dy })
  }, [look])
  /** Zooms keeping the point (cx, cy) of the code area where it is. */
  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const v = viewRef.current
    const zoom = Math.min(Math.max(v.zoom * factor, ZOOM_MIN), ZOOM_MAX)
    const r = ws.current!.getBoundingClientRect()
    const px = cx ?? r.width / 2
    const py = cy ?? r.height / 2
    const k = zoom / v.zoom
    look({ zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k })
  }, [look])
  const closeMenu = useCallback(() => setMenu(null), [])
  // Menus and the open field would stay behind when the blocks move.
  const closePopups = () => {
    setMenu(null)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  useEffect(() => {
    const el = ws.current!
    // Not passive: Ctrl+wheel must not zoom the whole page.
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.block-menu')) return
      e.preventDefault()
      closePopups()
      const r = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top)
      else if (e.shiftKey) pan(-(e.deltaY || e.deltaX), 0)
      else pan(-e.deltaX, -e.deltaY)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [pan, zoomAt])
  /** Dragging the empty background (or anywhere with the middle button). */
  const startPan = (e: React.PointerEvent) => {
    e.preventDefault()
    closePopups()
    let x = e.clientX
    let y = e.clientY
    const move = (ev: PointerEvent) => {
      pan(ev.clientX - x, ev.clientY - y)
      x = ev.clientX
      y = ev.clientY
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  useEffect(() => () => useStore.getState().setHover(null), [actorId])
  const dragEl = useRef<SVGGElement>(null)
  const flyout = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setCodeHistory({ undo: () => step(useStore.getState().selectedId, true), redo: () => step(useStore.getState().selectedId, false) })
    return () => {
      setCodeHistory(null)
      useStore.getState().setPicking(null)
    }
  }, [])
  useEffect(() => syncCanUndo(actorId), [actorId])
  // Another actor: close its menus (done while rendering, React's pattern for resetting state).
  const [openFor, setOpenFor] = useState(actorId)
  if (openFor !== actorId) {
    setOpenFor(actorId)
    setMenu(null)
    setEdit(null)
  }

  // What is drawn: the saved scripts, or while dragging the rest plus a gray
  // "ghost" where the stack would snap (like Scratch's insertion marker).
  const shown = useMemo(() => {
    if (!drag) return saved
    // A slot only lights up: previewing the block there would move it under the mouse.
    if (!target || target.kind === 'slot') return drag.rest
    const first = drag.blocks[0]
    const ghost: Block = { ...first, id: GHOST, body: first.body && [], else: first.else && [], cond: first.cond && null }
    if (target.top) {
      const s = drag.rest.find((x) => x.id === target.loc.list.script)!
      return prependTo(drag.rest, s.id, [ghost], s.x, s.y - layoutBlock(ghost, NAMES, target.loc, 0, 0).h)
    }
    return insertAt(drag.rest, target.loc, [ghost])
  }, [saved, drag, target])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const boxes = useMemo(() => {
    const names = edit ? { ...NAMES, draft: { blockId: edit.blockId, arg: edit.arg, text: edit.value } } : NAMES
    return shown.map((s) => layoutScript(s, names))
  }, [shown, objects, variables, pet, edit])

  // Block id -> its box, for clicks.
  const byId = useMemo(() => {
    const m = new Map<string, { box: BlockBox; slot?: Slot; scriptId: string }>()
    const one = (b: BlockBox, scriptId: string, slot?: Slot) => {
      m.set(b.block.id, { box: b, slot, scriptId })
      for (const r of b.rows)
        for (const p of r.pieces) if (p.kind === 'slot' && p.box) one(p.box, scriptId, { blockId: b.block.id, name: p.arg })
      for (const mo of b.mouths) for (const inner of mo.boxes) one(inner, scriptId)
    }
    for (const sb of boxes) for (const b of sb.boxes) one(b, sb.script.id)
    return m
  }, [boxes])

  // ---- dragging ----

  const toUnits = (clientX: number, clientY: number) => {
    const r = ws.current!.getBoundingClientRect()
    const v = viewRef.current
    const k = scaleNow()
    return { x: (clientX - r.left - v.x) / k - OX, y: (clientY - r.top - v.y) / k - OY }
  }

  /** `x`, `y`: the dragged stack's corner; `px`, `py`: the mouse. */
  const findTarget = (d: Drag, x: number, y: number, px: number, py: number): Target => {
    if (d.shape !== 'stack') {
      // Hexagons also fit where a value goes, but prefer the hexagon slots.
      const fits = (accepts: 'bool' | 'value') =>
        d.spots.filter((s): s is SlotSpot => s.kind === 'slot' && s.accepts === accepts)
      const dragged = { x, y, w: d.w, h: d.h }
      if (d.shape === 'value') return pickSlot(fits('value'), dragged, px, py)
      return pickSlot(fits('bool'), dragged, px, py) ?? pickSlot(fits('value'), dragged, px, py)
    }
    let best: Target = null
    let bestD = SNAP
    const first = d.blocks[0]
    const last = d.blocks[d.blocks.length - 1]
    const hat = opSpec(first.op).shape === 'hat'
    for (const s of d.spots) {
      if (s.kind !== 'stack') continue
      let sy = y
      const list = getList(d.rest, s.loc.list) ?? []
      if (s.top) {
        // Dropped right above a script: its bottom meets the script's top.
        if (isEnd(last) || opSpec(list[0].op).shape === 'hat') continue
        sy = y + d.h
      } else if (hat || !canInsert(list, s.loc.i, d.blocks)) continue
      const dist = Math.hypot(x - s.x, sy - s.y)
      if (dist < bestD) {
        bestD = dist
        best = s
      }
    }
    return best
  }

  const startDrag = (blocks: Block[], rest: Script[], fromWs: boolean, dx: number, dy: number) => {
    let w = 0
    let h = 0
    for (const b of blocks) {
      const box = layoutBlock(b, NAMES, { list: { script: '', steps: [] }, i: 0 }, 0, 0)
      w = Math.max(w, box.w)
      h += box.h
    }
    const shape = opSpec(blocks[0].op).shape
    const d: Drag = {
      blocks, shape: shape === 'bool' ? 'bool' : shape === 'round' ? 'value' : 'stack', dx, dy, w, h,
      fromWs, rest, spots: rest.flatMap((s) => spotsOf(layoutScript(s, NAMES))),
    }
    setMenu(null)
    setEdit(null)
    setDrag(d)
    return d
  }

  /** Pointer down on a block (code area or palette). Drags after a few pixels; else it's a click. */
  const onBlockDown = (e: React.PointerEvent, el: Element, grab: Grab, fieldArg: string | null, fieldEl: Element | null) => {
    if (e.button !== 0) return
    e.preventDefault()
    const sx = e.clientX
    const sy = e.clientY
    let d: Drag | null = null
    let last: Target = null
    let raf = 0
    let px = sx
    let py = sy

    const place = () => {
      if (!d || !dragEl.current) return
      dragEl.current.setAttribute('transform', `translate(${px},${py}) scale(${scaleNow()}) translate(${-d.dx},${-d.dy})`)
      const r = ws.current!.getBoundingClientRect()
      const inside = px >= r.left
      const u = toUnits(px, py)
      const tg = inside ? findTarget(d, u.x - d.dx, u.y - d.dy, u.x, u.y) : null
      if (!sameTarget(tg, last)) {
        last = tg
        setTarget(tg)
      }
    }
    // Scrolls the code area while the stack is held near its edges.
    const scroll = () => {
      raf = 0
      if (!d) return
      const r = ws.current!.getBoundingClientRect()
      let vx = 0
      let vy = 0
      if (px > r.right - EDGE) vx = 12
      else if (px > r.left && px < r.left + EDGE) vx = -12
      if (py > r.bottom - EDGE) vy = 12
      else if (py < r.top + EDGE && py > r.top - 40) vy = -12
      if ((vx || vy) && px > r.left) {
        pan(-vx, -vy)
        place()
        raf = requestAnimationFrame(scroll)
      }
    }

    const begin = () => {
      const st = useStore.getState()
      const id = st.selectedId
      if (!id) return null
      const scripts = st.scripts[id] ?? EMPTY
      if (grab.from === 'palette') {
        const copy = freshCopy([grab.block])
        if (countBlocks(scripts) + blockCount(copy) > BLOCKS_PER_ACTOR_MAX) {
          st.showToast(t('Este objeto já tem {n} blocos! Apague alguns para colocar mais.', { n: BLOCKS_PER_ACTOR_MAX }))
          return null
        }
        const r = el.getBoundingClientRect()
        return startDrag(copy, scripts, false, (sx - r.left) / SCALE, (sy - r.top) / SCALE + (opSpec(grab.block.op).shape === 'hat' ? -hatRoom() : 0))
      }
      const info = grab
      const script = scripts.find((s) => s.id === info.scriptId)
      if (!script) return null
      const taken = info.slot ? takeInput(scripts, info.slot) : takeFrom(scripts, info.loc)
      const blocks = Array.isArray(taken.taken) ? taken.taken : taken.taken ? [taken.taken] : []
      if (!blocks.length) return null
      const u = toUnits(sx, sy)
      const hit = byId.get(blocks[0].id)
      const bx = hit ? script.x + hit.box.x : u.x
      const by = hit ? script.y + hit.box.y : u.y
      // A block in a slot: grab point relative to the block itself.
      const r = el.getBoundingClientRect()
      const dx = info.slot ? (sx - r.left) / scaleNow() : u.x - bx
      const dy = info.slot ? (sy - r.top) / scaleNow() : u.y - by
      return startDrag(blocks, taken.scripts, true, dx, dy)
    }

    const onMove = (ev: PointerEvent) => {
      px = ev.clientX
      py = ev.clientY
      if (!d) {
        if (Math.hypot(px - sx, py - sy) < 4) return
        d = begin()
        if (!d) return cleanup()
      }
      place()
      if (!raf) raf = requestAnimationFrame(scroll)
    }

    const onUp = (ev: PointerEvent) => {
      cleanup()
      const id = useStore.getState().selectedId
      if (!d) {
        // A click: edit the field under the pointer.
        if (fieldArg && fieldEl && grab.from === 'ws') openField(grab, fieldArg, fieldEl)
        return
      }
      setDrag(null)
      setTarget(null)
      if (!id) return
      const r = ws.current!.getBoundingClientRect()
      // Dropped on the palette: deleted (or, from the palette, nothing).
      if (ev.clientX < r.left) {
        if (d.fromWs) commit(id, d.rest)
        return
      }
      const u = toUnits(ev.clientX, ev.clientY)
      const x = u.x - d.dx
      const y = u.y - d.dy
      const tg = findTarget(d, x, y, u.x, u.y)
      let next: Script[]
      if (!tg) next = addScript(d.rest, x, y, d.blocks)
      else if (tg.kind === 'slot') {
        const res = putInput(d.rest, tg.slot, d.blocks[0])
        next = res.displaced ? addScript(res.scripts, x + 40, y + 40, [res.displaced]) : res.scripts
      } else if (tg.top) {
        const s = d.rest.find((q) => q.id === tg.loc.list.script)!
        next = toFront(prependTo(d.rest, s.id, d.blocks, s.x, s.y - d.h), s.id)
      } else next = toFront(insertAt(d.rest, tg.loc, d.blocks), tg.loc.list.script)
      // A whole script moved without snapping keeps its place in the list order.
      commit(id, next)
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Put the dragged stack under the mouse as soon as it is drawn.
  useLayoutEffect(() => {
    if (drag && dragEl.current && !dragEl.current.getAttribute('transform')) dragEl.current.setAttribute('transform', 'translate(-9999,-9999)')
  }, [drag])

  // ---- fields ----

  const openField = (grab: Extract<Grab, { from: 'ws' }>, arg: string, el: Element) => {
    const id = useStore.getState().selectedId
    if (!id) return
    const box = byId.get(grab.blockId)?.box
    if (!box) return
    const { block, cat } = box
    const value = block.args?.[arg]
    const kind = (opSpec(block.op) as { args?: Record<string, string> }).args?.[arg]
    const cont = ws.current!
    const cr = cont.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const x = r.left - cr.left
    const y = r.top - cr.top
    const set = (v: number | string) => commit(id, setArg(useStore.getState().scripts[id] ?? EMPTY, block.id, arg, v))
    const below = { x, y: y + r.height + 4 }
    const type = (kind: 'num' | 'text', value: string) => setEdit({ blockId: block.id, arg, kind, value, x, y, k: scaleNow(), cat })
    if (kind === 'num' || kind === 'text' || kind === 'any') {
      type(kind === 'num' ? 'num' : 'text', typeof value === 'number' ? String(value).replace('.', LOCALE_COMMA) : String(value))
      return
    }
    const opt = (label: ReactNode, v: string) => ({ label, on: () => set(v) })
    if (kind === 'key') return setMenu({ ...below, items: KEYS.map((k) => opt(KEY_NAMES[k]?.() ?? k.toUpperCase(), k)) })
    if (kind === 'axis') return setMenu({ ...below, items: AXES.map((a) => opt(a, a)) })
    if (kind === 'stop') {
      // With blocks below it, only "outros scripts" (the others end the stack), like Scratch.
      const list = getList(useStore.getState().scripts[id] ?? EMPTY, grab.loc.list) ?? []
      const opts = grab.loc.i < list.length - 1 ? (['others'] as const) : STOP_OPTIONS
      return setMenu({ ...below, items: opts.map((o) => opt(STOP_NAMES[o](), o)) })
    }
    if (kind === 'color') {
      // One undo step per opening: only the first change goes into the history.
      let mine: Script[] | undefined
      const live = (hex: string) => {
        const now = useStore.getState().scripts[id] ?? EMPTY
        const next = setArg(now, block.id, arg, hex)
        if (now === mine) useStore.getState().setScripts(id, next)
        else commit(id, next)
        mine = next
      }
      // Kept inside the code area, which clips what goes past it.
      return setMenu({
        x: Math.max(4, Math.min(x, cr.width - 208)),
        y: Math.max(4, Math.min(below.y, cr.height - 232)),
        items: [],
        color: { value: String(value), set: live },
      })
    }
    if (kind === 'msg') {
      const all = messagesIn(Object.values(useStore.getState().scripts))
      if (!all.includes('mensagem1')) all.unshift('mensagem1')
      return setMenu({
        ...below,
        items: [
          ...all.map((m) => opt(m, m)),
          { label: t('Nova mensagem'), on: () => type('text', '') },
        ],
      })
    }
    if (kind === 'var') {
      return setMenu({ ...below, items: [...useStore.getState().variables.map((v) => opt(v.name, v.id)), ...variableMenu(String(value))] })
    }
    if (kind === 'target') {
      const st = useStore.getState()
      const used = targetsIn(Object.values(st.scripts)).filter((o) => o !== SELF && st.objects[o])
      return setMenu({
        ...below,
        items: [
          opt(t('este objeto'), SELF),
          ...used.map((o) => opt(st.objects[o].name, o)),
          {
            label: t('🎯 escolher no mundo…'),
            on: () => {
              st.setPicking((picked) => set(picked))
              st.showToast(t('Clique no objeto que o bloco vai usar. (Esc cancela)'))
            },
          },
        ],
      })
    }
  }

  const commitEdit = (e: Edit, text: string) => {
    setEdit(null)
    const id = useStore.getState().selectedId
    if (!id) return
    const scripts = useStore.getState().scripts[id] ?? EMPTY
    let v: number | string = text
    // An operator's number may be left blank, like in Scratch (it counts as 0).
    const round = opSpec(byId.get(e.blockId)!.box.block.op).shape === 'round'
    if (e.kind === 'num' && round && !text.trim()) v = ''
    else if (e.kind === 'num') {
      const n = Number(text.trim().replace(',', '.'))
      if (!text.trim() || !Number.isFinite(n)) return
      v = Math.min(Math.max(n, -1e6), 1e6)
    } else if (e.arg === 'msg') {
      v = text.trim().slice(0, 40)
      if (!v) return
    } else {
      // "mude para" and comparisons: what reads as a number is stored as one.
      const kind = (opSpec(byId.get(e.blockId)!.box.block.op) as { args?: Record<string, string> }).args?.[e.arg]
      const n = Number(text.trim().replace(',', '.'))
      v = kind === 'any' && text.trim() && Number.isFinite(n) ? Math.min(Math.max(n, -1e6), 1e6) : text.slice(0, 200)
    }
    commit(id, setArg(scripts, e.blockId, e.arg, v))
  }

  // ---- right click ----

  const onContext = (e: React.MouseEvent) => {
    e.preventDefault()
    const id = useStore.getState().selectedId
    if (!id) return
    const cont = ws.current!
    const cr = cont.getBoundingClientRect()
    const x = e.clientX - cr.left
    const y = e.clientY - cr.top
    const at = toUnits(e.clientX, e.clientY)
    const el = (e.target as Element).closest('[data-block]')
    const hit = el && byId.get(el.getAttribute('data-block')!)
    const scripts = () => useStore.getState().scripts[id] ?? EMPTY
    if (hit) {
      const loc = hit.box.loc
      return setMenu({
        x, y,
        items: [
          {
            label: t('Duplicar'),
            on: () => {
              const cur = scripts()
              const list = hit.slot ? [hit.box.block] : (getList(cur, loc.list) ?? []).slice(loc.i)
              const copy = freshCopy(list)
              if (countBlocks(cur) + blockCount(copy) > BLOCKS_PER_ACTOR_MAX) return useStore.getState().showToast(t('Este objeto já tem {n} blocos! Apague alguns para colocar mais.', { n: BLOCKS_PER_ACTOR_MAX }))
              commit(id, addScript(cur, at.x + 20, at.y + 20, copy))
            },
          },
          {
            label: t('Apagar bloco'),
            on: () => commit(id, hit.slot ? takeInput(scripts(), hit.slot).scripts : takeOne(scripts(), loc).scripts),
          },
        ],
      })
    }
    const st = useStore.getState()
    setMenu({
      x, y,
      items: [
        { label: t('Desfazer'), on: () => step(id, true), disabled: !st.codeCanUndo },
        { label: t('Refazer'), on: () => step(id, false), disabled: !st.codeCanRedo },
        { label: t('Organizar blocos'), on: () => { commit(id, cleanUp(scripts())); look(homeOf(id, viewRef.current.zoom)) }, disabled: !scripts().length },
      ],
    })
  }

  const onWsDown = (e: React.PointerEvent) => {
    setPetMenu(false)
    const target = e.target as Element
    if (target.closest('.block-menu, .field-input')) return
    if (e.button === 1) return startPan(e)
    const el = target.closest('[data-block]')
    if (!el) {
      setMenu(null)
      if (e.button === 0) startPan(e)
      return
    }
    const hit = byId.get(el.getAttribute('data-block')!)
    if (!hit) return
    const fieldEl = (e.target as Element).closest('[data-field]')
    // Blocks in a slot are grabbed by themselves; anything else drags from the block down.
    const grab: Grab = { from: 'ws', loc: hit.box.loc, slot: hit.slot, scriptId: hit.scriptId, blockId: hit.box.block.id }
    const own = fieldEl && fieldEl.closest('[data-block]') === el ? fieldEl : null
    onBlockDown(e, el, grab, own?.getAttribute('data-field') ?? null, own)
  }

  return (
    <section className={contrast ? 'code contrast' : 'code'} onContextMenu={(e) => e.preventDefault()}>
      <Palette
        actor={actor}
        pet={pet}
        flyout={flyout}
        onGrab={(e, el, block) => onBlockDown(e, el, { from: 'palette', block }, null, null)}
        onNewVariable={() => askNewVariable(setAsk)}
        onVariableMenu={(e, id) => {
          e.preventDefault()
          e.stopPropagation()
          // The menu lives in the code area: next to the palette, at the mouse's height.
          const r = ws.current!.getBoundingClientRect()
          setMenu({ x: 4, y: Math.max(4, Math.min(e.clientY - r.top, r.height - 100)), items: variableMenu(id) })
        }}
      />
      {ask && <VariableDialog key={ask.kind + ('id' in ask ? ask.id : '')} ask={ask} onClose={() => setAsk(null)} onDelete={deleteVariable} />}
      <div className="code-zoom">
        <button title={t('Bichinho nos blocos')} aria-label={t('Bichinho nos blocos')} aria-expanded={petMenu} onClick={() => setPetMenu(!petMenu)}>
          {pet === 'cat' ? '🐱' : pet === 'dog' ? '🐶' : '🐾'}
        </button>
        {petMenu && (
          <div className="block-menu">
            {PETS.map((p) => (
              <button key={p.id ?? 'none'} className={p.id === pet ? 'on' : ''} onClick={() => choosePet(p.id)}>
                {p.name()}
              </button>
            ))}
          </div>
        )}
        <button title={t('Alto contraste')} aria-label={t('Alto contraste')} aria-pressed={contrast} onClick={toggleContrast}>◐</button>
        <button title={t('Aumentar os blocos')} aria-label={t('Aumentar os blocos')} onClick={() => zoomAt(1.2)}>+</button>
        <button title={t('Diminuir os blocos')} aria-label={t('Diminuir os blocos')} onClick={() => zoomAt(1 / 1.2)}>−</button>
        <button title={t('Tamanho normal')} aria-label={t('Tamanho normal')} onClick={() => look(homeOf(actorId))}>=</button>
      </div>
      <div
        className="code-ws"
        ref={ws}
        onPointerDown={onWsDown}
        onContextMenu={onContext}
        onPointerMove={(e) => {
          const hit = byId.get((e.target as Element).closest('[data-block]')?.getAttribute('data-block') ?? '')
          const to = hit?.box.block.args?.target
          const id = typeof to === 'string' && to !== SELF ? to : null
          if (id !== useStore.getState().hoverId) useStore.getState().setHover(id)
        }}
        onPointerLeave={() => useStore.getState().setHover(null)}
      >
        <div className="code-title">
          {actor ? (
            <>
              <span aria-hidden>🧩</span> {t('Blocos de')} <b>{actor.name}</b>
            </>
          ) : null}
        </div>
        {!actor && (
          <div className="code-empty">
            <span className="emoji" aria-hidden>👆</span>
            {t('Clique num objeto no mundo para programar ele.')}
          </div>
        )}
        {actor && !saved.length && !drag && (
          <div className="code-empty soft">{t('Arraste blocos da esquerda para cá.')}</div>
        )}
        <svg className="code-svg" width="100%" height="100%">
          <g ref={world}>
            {boxes.map((sb) => (
              <ScriptView key={sb.script.id} sb={sb} />
            ))}
            {target?.kind === 'slot' && <rect className="blk-target" x={target.x - 3} y={target.y - 3} width={target.w + 6} height={target.h + 6} rx={target.accepts === 'bool' ? 6 : target.h / 2 + 3} />}
          </g>
        </svg>
        {edit && (
          <FieldInput
            edit={edit}
            onChange={(value) => setEdit({ ...edit, value })}
            onDone={(v) => (v === null ? setEdit(null) : commitEdit(edit, v))}
          />
        )}
        {menu?.color && (
          <div style={{ position: 'absolute', left: menu.x, top: menu.y }}>
            <ColorPicker value={menu.color.value} onChange={menu.color.set} onClose={closeMenu} />
          </div>
        )}
        {menu && !menu.color && (
          <div className="block-menu" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
            {menu.items.map((it, i) => (
              <button
                key={i}
                disabled={it.disabled}
                onClick={() => {
                  setMenu(null)
                  it.on()
                }}
              >
                {it.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {drag && (
        <svg className="code-drag">
          <g ref={dragEl}>
            <StackView boxes={dragBoxes(drag.blocks)} />
          </g>
        </svg>
      )}
    </section>
  )
}

const LOCALE_COMMA = (0.5).toLocaleString(document.documentElement.lang || undefined).includes(',') ? ',' : '.'

function dragBoxes(blocks: Block[]): BlockBox[] {
  return layoutScript({ id: 'drag', x: 0, y: 0, blocks }, NAMES).boxes
}

function ScriptView({ sb }: { sb: ScriptBox }) {
  return (
    <g transform={`translate(${sb.script.x},${sb.script.y})`}>
      <StackView boxes={sb.boxes} />
    </g>
  )
}

/** "Organizar blocos": scripts in one column, top to bottom, like Scratch. */
function cleanUp(scripts: Script[]): Script[] {
  let y = 24
  const sorted = [...scripts].sort((a, b) => a.y - b.y || a.x - b.x)
  let out = scripts
  for (const s of sorted) {
    const hat = opSpec(s.blocks[0].op).shape === 'hat'
    if (hat) y += hatRoom()
    out = moveScript(out, s.id, 24, y)
    y += layoutScript(s, NAMES).h + 40
  }
  return out
}

/** Sits exactly on the block's white field, like Scratch's: same size, font and zoom. */
function FieldInput({ edit, onChange, onDone }: { edit: Edit; onChange: (v: string) => void; onDone: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (v: string | null) => {
    if (done.current) return
    done.current = true
    onDone(v)
  }
  return (
    <input
      ref={ref}
      className={`field-input blk-${edit.cat}`}
      style={{
        left: edit.x,
        top: edit.y,
        width: fieldWidth(edit.arg === 'msg' ? 'menu' : edit.kind, edit.value) * edit.k,
        height: 32 * edit.k,
        borderRadius: 16 * edit.k,
        fontSize: `${12 * edit.k}pt`,
      }}
      value={edit.value}
      onChange={(e) => onChange(e.target.value)}
      inputMode={edit.kind === 'num' ? 'decimal' : undefined}
      maxLength={edit.arg === 'msg' ? 40 : 200}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(e.currentTarget.value)
        else if (e.key === 'Escape') finish(null)
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  )
}

// ---- palette ----

const HEADER_H = 40
const BUTTON_H = 36
const GAP = 24

function Palette({
  actor, pet, flyout, onGrab, onNewVariable, onVariableMenu,
}: {
  actor: SceneObject | null
  pet: Pet | null
  flyout: React.RefObject<HTMLDivElement | null>
  onGrab: (e: React.PointerEvent, el: Element, b: Block) => void
  onNewVariable: () => void
  onVariableMenu: (e: React.MouseEvent, id: string) => void
}) {
  const variables = useStore((s) => s.variables)
  const toggle = (id: string) => useStore.getState().setVariables(useStore.getState().variables.map((v) => (v.id === id ? { ...v, visible: !v.visible } : v)))
  const [active, setActive] = useState<Category>('motion')
  const pos = actor?.position
  const round = (n: number) => Math.round(n * 10) / 10
  const objectsVersion = useStore((s) => s.objects)

  // Lay the palette out once per actor position (goTo shows where the actor is, like Scratch).
  const content = useMemo(() => {
    const items: { cat: Category; y: number; header?: true; button?: true; variable?: Variable; box?: BlockBox }[] = []
    let y = 8
    for (const c of CATEGORIES) {
      items.push({ cat: c.id, y, header: true })
      y += HEADER_H
      let ops = PALETTE[c.id]
      let extra: Record<string, string> | undefined
      if (c.id === 'variables') {
        items.push({ cat: c.id, y, button: true })
        y += BUTTON_H + GAP
        for (const v of variables) {
          const box = layoutBlock(paletteBlock('variable', { var: v.id }), NAMES, { list: { script: '', steps: [] }, i: 0 }, 46, y)
          items.push({ cat: c.id, y, box, variable: v })
          y += box.h + GAP / 2
        }
        y += GAP / 2
        if (variables.length) extra = { var: variables[0].id }
        else ops = []
      }
      for (const op of ops) {
        if (op === null) {
          y += GAP / 2
          continue
        }
        const over = (op === 'goTo' || op === 'glide') && pos ? { x: round(pos[0]), y: round(pos[1]), z: round(pos[2]) } : extra
        const b = paletteBlock(op as Op, over)
        if (opSpec(b.op).shape === 'hat') y += hatRoom()
        const box = layoutBlock(b, NAMES, { list: { script: '', steps: [] }, i: 0 }, 12, y)
        items.push({ cat: c.id, y, box })
        y += box.h + GAP
      }
      y += GAP
    }
    // Room below the last category, so it can scroll up to the top like the others.
    const last = items.filter((i) => i.header).pop()!.y
    return { items, h: Math.max(y, last + 1100) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.[0], pos?.[1], pos?.[2], objectsVersion, variables, pet])

  const headerY = (c: Category) => content.items.find((i) => i.header && i.cat === c)!.y
  const go = (c: Category) => {
    setActive(c)
    flyout.current?.scrollTo({ top: headerY(c) * SCALE })
  }
  const onScroll = useCallback(() => {
    const top = (flyout.current?.scrollTop ?? 0) / SCALE + 20
    let cur: Category = 'motion'
    for (const c of CATEGORIES) if (headerY(c.id) <= top) cur = c.id
    setActive(cur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content])

  return (
    <>
      <nav className="code-cats">
        {CATEGORIES.map((c) => (
          <button key={c.id} className={active === c.id ? 'on' : ''} onClick={() => go(c.id)}>
            <span className={`cat-dot blk-${c.id}`} />
            {c.name()}
          </button>
        ))}
      </nav>
      <div className="code-flyout" ref={flyout} onScroll={onScroll}>
        <svg width={250} height={content.h * SCALE}>
          <g transform={`scale(${SCALE})`}>
            {content.items.map((it, i) =>
              it.header ? (
                <text key={i} className="flyout-head" x={12} y={it.y + 24}>
                  {CATEGORIES.find((c) => c.id === it.cat)!.name()}
                </text>
              ) : it.button ? (
                <g key={i} className="flyout-button" role="button" transform={`translate(12,${it.y})`} onClick={onNewVariable}>
                  <rect width={textWidth(t('Criar uma variável')) + 28} height={BUTTON_H} rx={8} />
                  <text x={14} y={BUTTON_H / 2}>{t('Criar uma variável')}</text>
                </g>
              ) : (
                <g key={i}>
                  {it.variable && (
                    <g
                      className={it.variable.visible ? 'flyout-button flyout-check on' : 'flyout-button flyout-check'}
                      role="checkbox"
                      aria-checked={it.variable.visible}
                      aria-label={t('Mostrar na tela')}
                      transform={`translate(12,${it.box!.y + it.box!.h / 2 - 12})`}
                      onClick={() => toggle(it.variable!.id)}
                    >
                      <title>{t('Mostrar na tela')}</title>
                      <rect width={24} height={24} rx={6} />
                      {it.variable.visible && <path d="M6 12 l4 5 l8 -10" />}
                    </g>
                  )}
                  <g
                    className={actor ? 'flyout-block' : 'flyout-block off'}
                    onPointerDown={(e) => actor && e.button === 0 && onGrab(e, e.currentTarget, it.box!.block)}
                    onContextMenu={it.variable && ((e) => onVariableMenu(e, it.variable!.id))}
                  >
                    <BlockShape box={it.box!} />
                  </g>
                  {it.variable && (
                    <g
                      className="flyout-button"
                      role="button"
                      aria-label={t('Renomear ou apagar')}
                      transform={`translate(${46 + it.box!.w + 10},${it.box!.y + it.box!.h / 2 - 15})`}
                      onClick={(e) => onVariableMenu(e, it.variable!.id)}
                    >
                      <title>{t('Renomear ou apagar')}</title>
                      <rect width={34} height={30} rx={8} />
                      <text x={8} y={13}>⋯</text>
                    </g>
                  )}
                </g>
              ),
            )}
          </g>
        </svg>
      </div>
    </>
  )
}
