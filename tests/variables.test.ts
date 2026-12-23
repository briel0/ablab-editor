import { describe, expect, it } from 'vitest'
import { createRunner } from '../src/blocks/run'
import type { Host, Pose } from '../src/blocks/run'
import { cloneScripts, countBlocks, parseScripts, parseVariables } from '../src/blocks/ast'
import type { Block, Script } from '../src/blocks/ast'
import { removeVariable, setArg } from '../src/blocks/edit'
import { parseWorld } from '../src/persistence'

let n = 0
const b = (op: Block['op'], args: Block['args'] = {}, extra: Partial<Block> = {}): Block => ({ id: 'b' + n++, op, args, ...extra })
const script = (...blocks: Block[]): Script => ({ id: 's' + n++, x: 0, y: 0, blocks })
const value = (id = 'pts') => b('variable', { var: id })
const op = (name: Block['op'], x: number | string | Block, y: number | string | Block) => {
  const block = b(name, { a: 0, b: 0 })
  for (const [k, v] of [['a', x], ['b', y]] as const) {
    if (typeof v === 'object') (block.inputs ??= {})[k] = v
    else block.args![k] = v
  }
  return block
}

function run(blocks: Block[], vars: Record<string, number | string> = { pts: 0 }, steps = 1) {
  const pose: Pose = { x: 0, y: 0, z: 0, dir: 0, rx: 0, ry: 0, rz: 0, size: 100, visible: true }
  const said: string[] = []
  const list = [script(b('flag'), ...blocks)]
  const host: Host = {
    scripts: () => list,
    actors: () => ['a'],
    pose: () => pose,
    setPose: (_, p) => void Object.assign(pose, p),
    keyDown: () => false,
    now: () => 0,
    full: () => {},
    say: (_, text) => void said.push(text),
    color: () => {},
    follow: () => {},
    getVar: (id) => vars[id],
    setVar: (id, v) => void (id in vars && (vars[id] = v)),
    showVar: () => {},
  }
  const r = createRunner(host, { maxThreads: 10, workMs: 1000 })
  r.flag()
  for (let i = 0; i < steps; i++) r.step()
  return { pose, said, vars }
}

/** What "diga [reporter]" shows. */
const show = (reporter: Block, vars?: Record<string, number | string>) =>
  run([b('say', { text: '' }, { inputs: { text: reporter } })], vars).said[0]

describe('operators', () => {
  it('does arithmetic, nested', () => {
    expect(show(op('add', 2, op('mul', 3, 4)))).toBe('14')
    expect(show(op('sub', 0.3, 0.1))).toBe('0.2')
  })

  it('never produces NaN or Infinity', () => {
    expect(show(op('div', 1, 0))).toBe('0')
    expect(show(op('add', 'abc', 1))).toBe('1')
  })

  it('compares numbers as numbers and text ignoring case', () => {
    expect(show(op('lt', 9, '10'))).toBe('true')
    expect(show(op('eq', 'Sim', 'sim'))).toBe('true')
    expect(show(op('eq', '', 0))).toBe('false')
    expect(show(op('gt', '2,5', 2))).toBe('true')
  })

  it('and, or, not; an empty slot is false', () => {
    const yes = () => op('eq', 1, 1)
    expect(show(b('and', {}, { inputs: { a: yes() } }))).toBe('false')
    expect(show(b('or', {}, { inputs: { b: yes() } }))).toBe('true')
    expect(show(b('not'))).toBe('true')
  })

  it('draws whole numbers inside the range, in either order', () => {
    for (let i = 0; i < 50; i++) expect(['1', '2', '3']).toContain(show(b('random', { from: 3, to: 1 })))
  })

  it('cuts a joined text that keeps growing', () => {
    const grow = b('setVar', { var: 'pts', value: 0 }, { inputs: { value: b('join', { a: '', b: 'xxxxxxxxxx' }, { inputs: { a: value() } }) } })
    const { vars } = run([b('repeat', { times: 100 }, { body: [grow] })], { pts: '' }, 100)
    expect(String(vars.pts)).toHaveLength(200)
  })
})

describe('variables', () => {
  it('sets, changes and reads', () => {
    const { vars, pose } = run([
      b('setVar', { var: 'pts', value: 5 }),
      b('changeVar', { var: 'pts', by: 2 }),
      b('rise', { steps: 0 }, { inputs: { steps: value() } }),
    ])
    expect(vars.pts).toBe(7)
    expect(pose.y).toBe(7)
  })

  it('counts until a condition, without the thread tricks', () => {
    const more = b('changeVar', { var: 'pts', by: 1 })
    const done = op('eq', value(), 3)
    const { said } = run(
      [b('forever', {}, { body: [more, b('if', {}, { cond: done, body: [b('say', { text: 'fim' }), b('stop', { what: 'all' })] })] })],
      { pts: 0 },
      10,
    )
    expect(said).toEqual(['fim'])
  })

  it('a deleted variable reads as 0', () => {
    expect(show(value('gone'))).toBe('0')
  })
})

describe('saved format', () => {
  const full = () => b('setVar', { var: 'pts', value: 'a' }, { inputs: { value: op('add', value(), 1) } })

  it('keeps plugged blocks, and counts and copies them', () => {
    const [s] = parseScripts([script(full())])
    expect(countBlocks([s])).toBe(3)
    const [copy] = cloneScripts([s])
    expect(copy.blocks[0].inputs!.value.id).not.toBe(s.blocks[0].inputs!.value.id)
    const add = s.blocks[0].inputs!.value
    expect(setArg([s], add.id, 'b', 9)[0].blocks[0].inputs!.value.args!.b).toBe(9)
  })

  it('drops a block that does not fit its slot', () => {
    const bad = b('if', {}, { cond: value() as Block, body: [] })
    const worse = b('not', {}, { inputs: { a: value() } })
    const stack = b('move', { steps: 1 }, { inputs: { steps: b('show') } })
    const [s] = parseScripts([script(bad, b('waitUntil', {}, { cond: worse }), stack)])
    expect(s.blocks[0].cond).toBeNull()
    expect(s.blocks[1].cond!.inputs).toBeUndefined()
    expect(s.blocks[2].inputs).toBeUndefined()
  })

  it('keeps a loose round block', () => {
    expect(parseScripts([script(value())])).toHaveLength(1)
  })

  it('reads variables and skips bad ones', () => {
    const list = parseVariables([
      { id: 'pts', name: ' Pontos ', value: 3, visible: false },
      { id: 'pts', name: 'repetida', value: 1 },
      { id: 'x', name: '' },
      { id: 'y', name: 'vida', value: {} },
      null,
    ])
    expect(list).toEqual([
      { id: 'pts', name: 'Pontos', value: 3, visible: false },
      { id: 'y', name: 'vida', value: 0, visible: true },
    ])
  })

  it('opens a version 3 world with no variables and a version 4 one with them', () => {
    const base = { app: 'ablab', objects: [] }
    expect(parseWorld({ ...base, version: 3 })!.variables).toEqual([])
    expect(parseWorld({ ...base, version: 4, variables: [{ id: 'a', name: 'a', value: 1 }] })!.variables).toHaveLength(1)
    expect(parseWorld({ ...base, version: 5 })).toBeNull()
  })
})

describe('deleting a variable', () => {
  it('takes its blocks with it, wherever they are, and leaves the rest alone', () => {
    const set = b('setVar', { var: 'pts', value: 1 })
    const move = b('move', { steps: 2 }, { inputs: { steps: value() } })
    const wait = b('waitUntil', {}, { cond: op('eq', value(), 1) })
    const loop = b('forever', {}, { body: [b('changeVar', { var: 'pts', by: 1 }), b('show')] })
    const list = [script(b('flag'), set, move, wait, loop), script(value()), script(b('flag'), b('hide'))]
    const next = removeVariable(list, 'pts')
    expect(next).toHaveLength(2)
    expect(next[0].blocks.map((x) => x.op)).toEqual(['flag', 'move', 'waitUntil', 'forever'])
    expect(next[0].blocks[1]).toMatchObject({ args: { steps: 2 }, inputs: undefined })
    expect(next[0].blocks[2].cond!.inputs).toBeUndefined()
    expect(next[0].blocks[3].body!.map((x) => x.op)).toEqual(['show'])
    expect(removeVariable(next, 'pts')).toBe(next)
  })
})
