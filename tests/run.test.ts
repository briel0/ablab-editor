import { describe, expect, it } from 'vitest'
import { createRunner } from '../src/blocks/run'
import type { Host, Pose } from '../src/blocks/run'
import type { Block, Script } from '../src/blocks/ast'

let n = 0
const b = (op: Block['op'], args?: Block['args'], extra: Partial<Block> = {}): Block => ({ id: 'b' + n++, op, args, ...extra })
const script = (...blocks: Block[]): Script => ({ id: 's' + n++, x: 0, y: 0, blocks })

function world(scripts: Record<string, Script[]>, limits = { maxThreads: 100, workMs: 8 }) {
  const poses: Record<string, Pose> = {}
  for (const id in scripts) poses[id] = { x: 0, y: 0, z: 0, dir: 0 }
  const keys = new Set<string>()
  const w = { time: 0, poses, keys, scripts, full: 0 }
  const host: Host = {
    scripts: (a) => w.scripts[a] ?? [],
    actors: () => Object.keys(w.scripts),
    pose: (a) => w.poses[a] ?? null,
    setPose: (a, p) => void Object.assign(w.poses[a], p),
    keyDown: (k) => keys.has(k),
    now: () => w.time,
    full: () => w.full++,
  }
  const r = createRunner(host, limits)
  const steps = (k: number) => {
    for (let i = 0; i < k; i++) {
      r.step()
      w.time += 1000 / 30
    }
  }
  return Object.assign(w, { r, steps })
}

describe('runner', () => {
  it('runs one loop round per step', () => {
    const w = world({ a: [script(b('flag'), b('forever', undefined, { body: [b('turnRight', { deg: 5 })] }))] })
    w.r.flag()
    w.steps(10)
    expect(w.poses.a.dir).toBe(50)
  })

  it('moves forward where the front points', () => {
    const w = world({ a: [script(b('flag'), b('move', { steps: 2 }), b('turnRight', { deg: 90 }), b('move', { steps: 3 }))] })
    w.r.flag()
    w.steps(1)
    expect(w.poses.a.z).toBeCloseTo(2)
    expect(w.poses.a.x).toBeCloseTo(-3)
    expect(w.r.count).toBe(0)
  })

  it('pointTo faces the other object', () => {
    const w = world({ a: [script(b('flag'), b('pointTo', { target: 'c' }), b('move', { steps: 5 }))], c: [] })
    w.poses.c = { x: 3, y: 0, z: 4, dir: 0 }
    w.r.flag()
    w.steps(1)
    expect(w.poses.a.x).toBeCloseTo(3)
    expect(w.poses.a.z).toBeCloseTo(4)
  })

  it('wait and glide use the clock', () => {
    const w = world({ a: [script(b('flag'), b('wait', { secs: 1 }), b('glide', { secs: 1, x: 10, y: 0, z: 0 }))] })
    w.r.flag()
    w.steps(29)
    expect(w.poses.a.x).toBe(0)
    w.steps(17)
    expect(w.poses.a.x).toBeGreaterThan(3)
    expect(w.poses.a.x).toBeLessThan(7)
    w.steps(30)
    expect(w.poses.a.x).toBe(10)
  })

  it('if with key pressed', () => {
    const move = b('if', undefined, { cond: b('keyPressed', { key: 'up' }), body: [b('rise', { steps: 1 })] })
    const w = world({ a: [script(b('flag'), b('forever', undefined, { body: [move] }))] })
    w.r.flag()
    w.steps(3)
    w.keys.add('up')
    w.steps(2)
    expect(w.poses.a.y).toBe(2)
  })

  it('broadcast and wait, across actors', () => {
    const w = world({
      a: [script(b('flag'), b('broadcastWait', { msg: 'go' }), b('rise', { steps: 1 }))],
      c: [script(b('receive', { msg: 'go' }), b('repeat', { times: 3 }, { body: [b('rise', { steps: 1 })] }))],
    })
    w.r.flag()
    w.steps(2)
    expect(w.poses.a.y).toBe(0)
    w.steps(6)
    expect(w.poses.c.y).toBe(3)
    expect(w.poses.a.y).toBe(1)
  })

  it('stop all / this / others', () => {
    const spin = () => script(b('flag'), b('forever', undefined, { body: [b('turnRight', { deg: 1 })] }))
    const w = world({ a: [spin(), script(b('key', { key: 'x' }), b('stop', { what: 'others' }))] })
    w.r.flag()
    w.r.key('x')
    w.steps(3)
    expect(w.r.count).toBe(0)
  })

  it('editing a number while running changes the next round', () => {
    const turn = b('turnRight', { deg: 1 })
    const s = script(b('flag'), b('forever', undefined, { body: [turn] }))
    const w = world({ a: [s] })
    w.r.flag()
    w.steps(2)
    w.scripts.a = [{ ...s, blocks: [s.blocks[0], { ...s.blocks[1], body: [{ ...turn, args: { deg: 10 } }] }] }]
    w.steps(1)
    expect(w.poses.a.dir).toBe(12)
  })

  it('deleting the running script ends its thread', () => {
    const w = world({ a: [script(b('flag'), b('forever', undefined, { body: [b('turnRight', { deg: 1 })] }))] })
    w.r.flag()
    w.steps(1)
    w.scripts.a = []
    w.steps(2)
    expect(w.r.count).toBe(0)
  })

  it('caps the threads and says so', () => {
    const many = Array.from({ length: 5 }, () => script(b('flag'), b('wait', { secs: 5 })))
    const w = world({ a: many }, { maxThreads: 3, workMs: 8 })
    w.r.flag()
    expect(w.r.count).toBe(3)
    expect(w.full).toBe(2)
  })

  it('out of time, the others run in the next step', () => {
    const spin = () => script(b('flag'), b('forever', undefined, { body: [b('turnRight', { deg: 1 })] }))
    const w = world({ a: [spin()], c: [spin()] }, { maxThreads: 100, workMs: 0 })
    w.r.flag()
    w.r.step()
    expect([w.poses.a.dir, w.poses.c.dir]).toEqual([1, 0])
    w.r.step()
    expect([w.poses.a.dir, w.poses.c.dir]).toEqual([1, 1])
  })

  it('a key hat does not restart while running; the flag does', () => {
    const w = world({ a: [script(b('key', { key: 'a' }), b('rise', { steps: 1 }), b('wait', { secs: 1 }))] })
    w.r.key('a')
    w.steps(2)
    w.r.key('a')
    w.steps(2)
    expect(w.poses.a.y).toBe(1)
  })
})
