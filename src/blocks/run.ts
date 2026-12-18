// Runs the scripts, like Scratch: 30 steps a second, each script a "thread"
// that gives up its turn at the end of every loop round and while waiting.
// No three.js and no store here (tests use a fake world): the Stage gives a
// Host. Blocks are looked up by id at every step, so editing a block while it
// runs takes effect on its next turn.

import { SELF } from './ast'
import type { Block, Op, Script } from './ast'

export interface Pose {
  x: number
  y: number
  z: number
  /** Where the front points, degrees around the vertical axis (0 = +Z, grows like a compass). */
  dir: number
  /** Rotation on each axis, degrees, as the properties panel shows it. */
  rx: number
  ry: number
  rz: number
  /** % of the size in the editor. */
  size: number
  visible: boolean
}

export interface Host {
  scripts: (actor: string) => readonly Script[]
  actors: () => readonly string[]
  /** null: the object does not exist. */
  pose: (actor: string) => Pose | null
  setPose: (actor: string, p: Partial<Pose>) => void
  keyDown: (key: string) => boolean
  /** Speech balloon; '' removes it. */
  say: (actor: string, text: string, think: boolean) => void
  color: (actor: string, color: string) => void
  /** Camera follows this object; null lets it go. */
  follow: (actor: string | null) => void
  /** Milliseconds. */
  now: () => number
  /** The thread limit was hit (some blocks will not run). */
  full: () => void
}

interface Thread {
  actor: string
  script: string
  gen: Generator<void, void, void>
  done: boolean
}

export interface Limits {
  maxThreads: number
  /** Most time spent in one step; the rest runs in the next. */
  workMs: number
}

const clampSize = (n: number) => Math.min(Math.max(n, 5), 1000)

export function createRunner(host: Host, limits: Limits) {
  let threads: Thread[] = []
  let cursor = 0
  /** Who last wrote each actor's balloon: "diga por 2 s" only removes its own. */
  const balloons = new Map<string, number>()
  let balloon = 0
  const speak = (actor: string, text: string, think: boolean) => {
    balloons.set(actor, ++balloon)
    host.say(actor, text, think)
    return balloon
  }
  /** Block id -> block, per actor; rebuilt when the actor's scripts change. */
  const index = new Map<string, { from: readonly Script[]; map: Map<string, Block> }>()

  function blockOf(actor: string, id: string): Block | undefined {
    const from = host.scripts(actor)
    let e = index.get(actor)
    if (!e || e.from !== from) {
      const map = new Map<string, Block>()
      const add = (b: Block) => {
        map.set(b.id, b)
        if (b.cond) add(b.cond)
        b.body?.forEach(add)
        b.else?.forEach(add)
      }
      for (const s of from) s.blocks.forEach(add)
      index.set(actor, (e = { from, map }))
    }
    return e.map.get(id)
  }

  /** Starts a script; if it is already running, it starts over (same place in line). */
  function start(actor: string, script: string, restart = true): Thread | null {
    const running = threads.find((t) => !t.done && t.actor === actor && t.script === script)
    if (running && !restart) return running
    if (!running && threads.filter((t) => !t.done).length >= limits.maxThreads) {
      host.full()
      return null
    }
    const t = { actor, script, done: false } as Thread
    t.gen = runScript(t)
    if (running) {
      running.done = true
      threads[threads.indexOf(running)] = t
    } else threads.push(t)
    return t
  }

  function startHats(match: (hat: Block, actor: string) => boolean, restart = true): Thread[] {
    const out: Thread[] = []
    for (const actor of host.actors()) {
      for (const s of host.scripts(actor)) {
        const hat = s.blocks[0]
        if (!hat || !match(hat, actor)) continue
        const t = start(actor, s.id, restart)
        if (t) out.push(t)
      }
    }
    return out
  }

  function* runScript(t: Thread) {
    const list = () => host.scripts(t.actor).find((s) => s.id === t.script)?.blocks ?? []
    yield* runList(t, list)
  }

  /** Runs a list that may change while running: goes on from the last block run. */
  function* runList(t: Thread, list: () => readonly Block[]): Generator<void, void, void> {
    let i = 0
    let prev = ''
    for (;;) {
      const l = list()
      if (prev && l[i - 1]?.id !== prev) {
        const at = l.findIndex((b) => b.id === prev)
        if (at >= 0) i = at + 1
        else i = Math.max(0, i - 1)
      }
      const b = l[i]
      if (!b || t.done) return
      prev = b.id
      i++
      yield* runBlock(t, b.id)
    }
  }

  function* runBlock(t: Thread, id: string): Generator<void, void, void> {
    const get = () => blockOf(t.actor, id)
    const b = get()
    if (!b) return
    const num = (name: string) => Number(get()?.args?.[name] ?? 0)
    const str = (name: string) => String(get()?.args?.[name] ?? '')
    const mouth = (m: 'body' | 'else') => () => get()?.[m] ?? []
    const test = () => {
      const c = get()?.cond
      return !!c && c.op === 'keyPressed' && host.keyDown(String(c.args?.key))
    }
    const pose = () => host.pose(t.actor)
    const set = (p: Partial<Pose>) => host.setPose(t.actor, p)
    const target = () => {
      const id = str('target')
      return host.pose(id === SELF ? t.actor : id)
    }
    const waitFor = function* (secs: number) {
      const end = host.now() + Math.max(0, secs) * 1000
      // At least one step, like Scratch ("espere 0" still waits a turn).
      do yield
      while (host.now() < end)
    }

    const actions: Partial<Record<Op, () => void>> = {
      move: () => {
        const p = pose()
        if (!p) return
        const r = (p.dir * Math.PI) / 180
        set({ x: p.x - Math.sin(r) * num('steps'), z: p.z + Math.cos(r) * num('steps') })
      },
      rise: () => {
        const p = pose()
        if (p) set({ y: p.y + num('steps') })
      },
      turnRight: () => {
        const p = pose()
        if (p) set({ dir: p.dir + num('deg') })
      },
      turnLeft: () => {
        const p = pose()
        if (p) set({ dir: p.dir - num('deg') })
      },
      turnAxis: () => {
        const p = pose()
        const k = `r${str('axis') as 'x' | 'y' | 'z'}` as const
        if (p) set({ [k]: p[k] + num('deg') })
      },
      setRotation: () => set({ [`r${str('axis')}`]: num('deg') }),
      pointDir: () => set({ dir: num('deg') }),
      pointTo: () => {
        const p = pose()
        const o = target()
        if (p && o && (o.x !== p.x || o.z !== p.z)) set({ dir: (Math.atan2(p.x - o.x, o.z - p.z) * 180) / Math.PI })
      },
      goTo: () => set({ x: num('x'), y: num('y'), z: num('z') }),
      goToObj: () => {
        const o = target()
        if (o) set({ x: o.x, y: o.y, z: o.z })
      },
      changeBy: () => {
        const p = pose()
        const axis = str('axis') as 'x' | 'y' | 'z'
        if (p) set({ [axis]: p[axis] + num('by') })
      },
      setTo: () => set({ [str('axis')]: num('to') }),
      broadcast: () => void send(str('msg')),
      say: () => void speak(t.actor, str('text'), false),
      think: () => void speak(t.actor, str('text'), true),
      setColor: () => host.color(t.actor, str('color')),
      setSize: () => set({ size: clampSize(num('pct')) }),
      changeSize: () => {
        const p = pose()
        if (p) set({ size: clampSize(p.size + num('by')) })
      },
      show: () => set({ visible: true }),
      hide: () => set({ visible: false }),
      camFollow: () => {
        const id = str('target')
        host.follow(id === SELF ? t.actor : id)
      },
      camFree: () => host.follow(null),
    }

    switch (b.op) {
      case 'forever':
        for (;;) {
          if (!get()) return
          yield* runList(t, mouth('body'))
          yield
        }
      case 'repeat': {
        const times = Math.round(num('times'))
        for (let n = 0; n < times; n++) {
          yield* runList(t, mouth('body'))
          yield
        }
        return
      }
      case 'if':
        if (test()) yield* runList(t, mouth('body'))
        return
      case 'ifElse':
        yield* runList(t, mouth(test() ? 'body' : 'else'))
        return
      case 'waitUntil':
        while (!test()) yield
        return
      case 'wait':
        yield* waitFor(num('secs'))
        return
      case 'sayFor':
      case 'thinkFor': {
        const mine = speak(t.actor, str('text'), b.op === 'thinkFor')
        yield* waitFor(num('secs'))
        if (balloons.get(t.actor) === mine) speak(t.actor, '', false)
        return
      }
      case 'glide': {
        const start = pose()
        if (!start) return
        const from = { ...start }
        const to = { x: num('x'), y: num('y'), z: num('z') }
        const t0 = host.now()
        const ms = Math.max(0, num('secs')) * 1000
        for (;;) {
          const k = ms ? Math.min(1, (host.now() - t0) / ms) : 1
          set({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k })
          if (k >= 1) return
          yield
        }
      }
      case 'broadcastWait': {
        const sent = send(str('msg'))
        while (sent.some((s) => !s.done)) yield
        return
      }
      case 'stop': {
        const what = str('what')
        if (what === 'all') stopAll()
        else if (what === 'this') t.done = true
        else for (const o of threads) if (o !== t && o.actor === t.actor) o.done = true
        // Give up the turn so the finished thread is dropped right away.
        if (t.done) yield
        return
      }
      default:
        actions[b.op]?.()
    }
  }

  const send = (msg: string) => startHats((h) => h.op === 'receive' && h.args?.msg === msg)

  function stopAll() {
    for (const t of threads) t.done = true
  }

  return {
    flag: () => startHats((h) => h.op === 'flag'),
    /** A key went down (repeats too). A script already running is left alone. */
    key: (key: string) => startHats((h) => h.op === 'key' && (h.args?.key === key || h.args?.key === 'any'), false),
    click: (actor: string) => startHats((h, a) => a === actor && h.op === 'clicked'),
    stopAll,
    /** One step: every thread gets a turn, until the time slice runs out. */
    step() {
      const began = host.now()
      const n = threads.length
      let ran = 0
      if (cursor >= n) cursor = 0
      // Threads started during this step (broadcast) also run in it.
      for (let i = cursor; ran < threads.length; ran++, i = (i + 1) % threads.length) {
        const t = threads[i]
        if (!t.done && t.gen.next().done) t.done = true
        if (host.now() - began >= limits.workMs) {
          cursor = i + 1
          break
        }
      }
      threads = threads.filter((t) => !t.done)
    },
    get count() {
      return threads.filter((t) => !t.done).length
    },
  }
}

export type Runner = ReturnType<typeof createRunner>
