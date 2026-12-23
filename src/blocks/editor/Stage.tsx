import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import type { ScriptMap } from '../../store'
import { MAX_THREADS, TICK_WORK_MS, TICKS_PER_SECOND } from '../../config'
import { registry, sceneApi } from '../../scene/sceneApi'
import { actorObject, Rig, rigs } from '../../scene/rig'
import { leaderOf, membersOf } from '../../groups'
import { frontOf } from '../../catalog/front'
import { LOCALE, t } from '../../i18n'
import { createRunner } from '../run'
import * as looks from './looks'
import type { Host, Runner } from '../run'

// ▶ ■ over the small stage. Running moves the Object3Ds directly and never
// writes to the store (so no undo step, no autosave): ■ just puts every object
// back to what the store says.

const DEG = Math.PI / 180
const held = new Set<string>()
let runner: Runner | null = null
let timer: ReturnType<typeof setInterval> | undefined
let dirty = false

const EMPTY: ScriptMap[string] = []

// What the blocks changed in variables. Kept out of the store while running
// (no autosave 30 times a second); ■ writes it there, so values stay, like Scratch.
const live = new Map<string, { value?: number | string; visible?: boolean }>()
const change = (id: string, p: { value?: number | string; visible?: boolean }) => live.set(id, { ...live.get(id), ...p })
const variable = (id: string) => useStore.getState().variables.find((v) => v.id === id)

// Labels on the screen, written straight to the DOM: React must not render 30
// times a second. Only what changed is touched.
let monitors: HTMLDivElement | null = null
let stale = false

const readable = (v: number | string) => (typeof v === 'number' ? v.toLocaleString(LOCALE, { maximumFractionDigits: 6, useGrouping: false }) : v)

function paintMonitors() {
  stale = false
  if (!monitors) return
  const shown = useStore.getState().variables.filter((v) => live.get(v.id)?.visible ?? v.visible)
  shown.forEach((v, i) => {
    let el = monitors!.children[i]
    if (!el) {
      el = monitors!.appendChild(document.createElement('div'))
      el.className = 'monitor'
      el.append(document.createElement('span'), document.createElement('b'))
    }
    const [name, value] = el.children
    const text = String(readable(live.get(v.id)?.value ?? v.value))
    if (name.textContent !== v.name) name.textContent = v.name
    if (value.textContent !== text) value.textContent = text
  })
  while (monitors.children.length > shown.length) monitors.lastChild!.remove()
}

const holdMonitors = (el: HTMLDivElement | null) => {
  monitors = el
  paintMonitors()
}

function keepVariables() {
  if (!live.size) return
  const s = useStore.getState()
  s.setVariables(s.variables.map((v) => ({ ...v, ...live.get(v.id) })))
  live.clear()
}

/** The pieces an actor is made of (a glued set, or just itself). */
const piecesOf = (id: string) => rigs.get(id)?.ids ?? [id]

const host: Host = {
  scripts: (id) => useStore.getState().scripts[id] ?? EMPTY,
  actors: () => {
    const s = useStore.getState()
    return s.order.filter((id) => s.scripts[id]?.length)
  },
  pose: (of) => {
    // "Outro objeto" may point at a piece: it means the set.
    const id = leaderOf(useStore.getState().objects, of)
    const g = actorObject(id)
    if (!g) return null
    const o = useStore.getState().objects[id]
    if (!o) return null
    return {
      x: g.position.x, y: g.position.y, z: g.position.z, dir: -g.rotation.y / DEG - frontOf(o),
      rx: g.rotation.x / DEG, ry: g.rotation.y / DEG, rz: g.rotation.z / DEG,
      size: (rigs.has(id) ? g.scale.x : g.scale.x / o.scale[0]) * 100, visible: g.visible,
    }
  },
  setPose: (id, p) => {
    const g = actorObject(id)
    if (!g) return
    if (p.x !== undefined) g.position.x = p.x
    if (p.y !== undefined) g.position.y = p.y
    if (p.z !== undefined) g.position.z = p.z
    const o = useStore.getState().objects[id]
    if (p.dir !== undefined) g.rotation.y = -(p.dir + frontOf(o)) * DEG
    if (p.rx !== undefined) g.rotation.x = p.rx * DEG
    if (p.ry !== undefined) g.rotation.y = p.ry * DEG
    if (p.rz !== undefined) g.rotation.z = p.rz * DEG
    const rig = rigs.get(id)
    if (p.size !== undefined && o) looks.resize(g, rig ? [1, 1, 1] : o.scale, p.size)
    if (p.visible !== undefined) {
      g.visible = p.visible
      for (const piece of rig?.ids ?? []) registry.get(piece)!.visible = p.visible
    }
    rig?.apply()
    dirty = true
  },
  say: (id, text, think) => {
    looks.say(id, text, think)
    dirty = true
  },
  color: (id, color) => {
    for (const piece of piecesOf(id)) {
      const g = registry.get(piece)
      const o = useStore.getState().objects[piece]
      if (g && o) looks.tint(g, o.kind === 'part', color)
    }
    dirty = true
  },
  follow: (id) => {
    looks.follow(id && leaderOf(useStore.getState().objects, id))
    dirty = true
  },
  keyDown: (k) => (k === 'any' ? held.size > 0 : held.has(k)),
  now: () => performance.now(),
  getVar: (id) => (variable(id) ? (live.get(id)?.value ?? variable(id)!.value) : undefined),
  setVar: (id, value) => {
    if (variable(id)) change(id, { value })
    stale = true
  },
  showVar: (id, visible) => {
    if (variable(id)) change(id, { visible })
    stale = true
  },
  format: (n) => String(readable(n)),
  full: () => useStore.getState().showToast(t('Tem coisa demais acontecendo ao mesmo tempo! Alguns blocos não vão rodar.')),
}

function restore() {
  const s = useStore.getState()
  for (const id of s.order) {
    const g = registry.get(id)
    const o = s.objects[id]
    if (!g || !o) continue
    g.position.fromArray(o.position)
    g.rotation.set(o.rotation[0], o.rotation[1], o.rotation[2], 'YXZ')
    g.scale.fromArray(o.scale)
    g.visible = true
    looks.untint(g)
  }
  looks.reset()
  rigs.clear()
  paintMonitors()
  sceneApi.invalidate()
}

/** One rig per glued set, facing where its leader faces. */
function buildRigs() {
  const { objects, order } = useStore.getState()
  for (const id of order) {
    if (objects[id].group !== id) continue
    const rig = new Rig(membersOf(objects, order, id))
    rig.sync(registry.get(id)?.rotation.y ?? 0)
    rig.record()
    rigs.set(id, rig)
  }
}

function tick() {
  runner?.step()
  if (stale) paintMonitors()
  if (looks.track()) dirty = true
  if (dirty) sceneApi.invalidate()
  dirty = false
}

function go() {
  if (runner) restore() // ▶ again: from the start, like a fresh run
  runner?.stopAll()
  const s = useStore.getState()
  s.setTool('select') // the world is locked while running: no drawing, no align
  looks.begin()
  buildRigs()
  runner = createRunner(host, { maxThreads: MAX_THREADS, workMs: TICK_WORK_MS })
  sceneApi.stageClick = (id) => {
    if (actorObject(id)?.visible) runner?.click(id)
  }
  clearInterval(timer)
  timer = setInterval(tick, 1000 / TICKS_PER_SECOND)
  useStore.getState().setRunning(true)
  ;(document.activeElement as HTMLElement | null)?.blur() // space must not press ▶ again
  runner.flag()
}

/** `keep` false: the world was replaced, so what ran no longer belongs to it. */
function stop(keep = true) {
  if (!runner) return
  if (keep) keepVariables()
  live.clear()
  clearInterval(timer)
  runner.stopAll()
  runner = null
  sceneApi.stageClick = null
  held.clear()
  useStore.getState().setRunning(false)
  restore()
}

/** KeyboardEvent.key -> the names blocks use. */
function keyName(e: KeyboardEvent): string | null {
  if (e.key === ' ') return 'space'
  if (e.key.startsWith('Arrow')) return e.key.slice(5).toLowerCase()
  const k = e.key.toLowerCase()
  return /^[a-z0-9]$/.test(k) ? k : null
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')

const SMALL_KEY = 'ablab:stage-small'
function readSmall() {
  try {
    return localStorage.getItem(SMALL_KEY) === '1'
  } catch {
    return false
  }
}

export default function Stage() {
  const running = useStore((s) => s.running)
  const code = useStore((s) => s.mode === 'code')
  const [full, setFull] = useState(false)
  // Scratch's two stage sizes; large is its default too. Kept across reloads.
  const [small, setSmall] = useState(() => readSmall())
  useEffect(() => {
    try {
      localStorage.setItem(SMALL_KEY, small ? '1' : '')
    } catch {
      // Storage blocked: the choice lasts until the page closes.
    }
    document.body.classList.toggle('stage-small', small)
    return () => document.body.classList.remove('stage-small')
  }, [small])

  useEffect(() => {
    if (!code) setFull(false)
  }, [code])
  useEffect(() => {
    if (!full) return
    document.body.classList.add('stage-full')
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    window.addEventListener('keydown', esc)
    return () => {
      document.body.classList.remove('stage-full')
      window.removeEventListener('keydown', esc)
    }
  }, [full])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = keyName(e)
      if (!k || !runner || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      held.add(k)
      runner.key(k)
    }
    const up = (e: KeyboardEvent) => {
      const k = keyName(e)
      if (k) held.delete(k)
    }
    const blur = () => held.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    // "Novo" or "Abrir" while running: the world changed, stop.
    const unsubscribe = useStore.subscribe((s, prev) => {
      if (s.variables !== prev.variables) {
        // The checkbox in the palette beats an earlier "mostre" / "esconda".
        for (const v of s.variables) {
          const was = prev.variables.find((p) => p.id === v.id)
          if (was && was.visible !== v.visible) delete live.get(v.id)?.visible
        }
        paintMonitors()
      }
      if (s.objects !== prev.objects) stop(false)
      else if (s.mode === 'paint' && prev.mode !== 'paint') stop()
    })
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      unsubscribe()
      stop()
    }
  }, [])

  return (
    <>
    <div ref={holdMonitors} className="monitors" />
    <div className="stage-controls">
      <button className={running ? 'flag on' : 'flag'} title={t('Rodar os blocos')} aria-label={t('Rodar os blocos')} onClick={go}>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M4 2 V23" stroke="#45993d" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M5 3 c5 -3 9 3 15 0 v11 c-6 3 -10 -3 -15 0 z" fill="#4cbf56" stroke="#45993d" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </button>
      <button className="halt" disabled={!running} title={t('Parar')} aria-label={t('Parar')} onClick={() => stop()}>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" fill="#ec5959" stroke="#b84848" strokeWidth="1.5" />
        </svg>
      </button>
      {code && (
        <span className="stage-sizes">
          {[true, false].map((s) => (
            <button key={String(s)} className={small === s ? 'size on' : 'size'} title={s ? t('Palco pequeno') : t('Palco grande')} aria-label={s ? t('Palco pequeno') : t('Palco grande')} aria-pressed={small === s} onClick={() => setSmall(s)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <rect x={s ? 13 : 9} y="5" width={s ? 8 : 12} height={s ? 7 : 14} rx="1" fill="currentColor" />
              </svg>
            </button>
          ))}
        </span>
      )}
      {code && (
        <button className="full" title={t('Tela cheia (Esc sai)')} aria-label={t('Tela cheia (Esc sai)')} onClick={() => setFull((f) => !f)}>
          ⛶
        </button>
      )}
    </div>
    </>
  )
}
