import { describe, expect, it } from 'vitest'
import { canInsert, childPath, insertAt, prependTo, putCond, rootPath, setArg, takeCond, takeFrom, takeOne } from '../src/blocks/edit'
import { parseScripts } from '../src/blocks/ast'
import type { Block, Script } from '../src/blocks/ast'

const b = (op: Block['op'], extra: Partial<Block> = {}): Block => ({ id: op + Math.random().toString(36).slice(2, 6), op, ...extra })
const ops = (l: Block[] | undefined) => l?.map((x) => x.op)

function sample(): Script[] {
  return [{ id: 's', x: 10, y: 10, blocks: [b('flag'), b('show'), b('repeat', { args: { times: 3 }, body: [b('move'), b('hide')] }), b('wait')] }]
}

describe('edit', () => {
  it('dragging from the middle takes that block and everything below', () => {
    const r = takeFrom(sample(), { list: rootPath('s'), i: 1 })
    expect(ops(r.taken)).toEqual(['show', 'repeat', 'wait'])
    expect(ops(r.scripts[0].blocks)).toEqual(['flag'])
  })

  it('dragging the first block removes the script', () => {
    expect(takeFrom(sample(), { list: rootPath('s'), i: 0 }).scripts).toEqual([])
  })

  it('takes blocks out of a C mouth', () => {
    const r = takeFrom(sample(), { list: childPath(rootPath('s'), 2, 'body'), i: 1 })
    expect(ops(r.taken)).toEqual(['hide'])
    expect(ops(r.scripts[0].blocks[2].body)).toEqual(['move'])
  })

  it('inserts between blocks and inside mouths (nested too)', () => {
    let s = insertAt(sample(), { list: rootPath('s'), i: 2 }, [b('forever', { body: [] })])
    expect(ops(s[0].blocks)).toEqual(['flag', 'show', 'forever', 'repeat', 'wait'])
    s = insertAt(s, { list: childPath(rootPath('s'), 2, 'body'), i: 0 }, [b('if', { cond: null, body: [] })])
    s = insertAt(s, { list: childPath(childPath(rootPath('s'), 2, 'body'), 0, 'body'), i: 0 }, [b('say', { args: { text: 'oi' } })])
    expect(ops(s[0].blocks[2].body![0].body)).toEqual(['say'])
  })

  it('deleting one block heals the stack', () => {
    const r = takeOne(sample(), { list: rootPath('s'), i: 1 })
    expect(ops(r.scripts[0].blocks)).toEqual(['flag', 'repeat', 'wait'])
  })

  it('hexagon slot: put, swap out the old one, take', () => {
    const s: Script[] = [{ id: 's', x: 0, y: 0, blocks: [b('if', { cond: null, body: [] })] }]
    const k1 = b('keyPressed', { args: { key: 'up' } })
    const k2 = b('keyPressed', { args: { key: 'down' } })
    const a = putCond(s, { list: rootPath('s'), i: 0 }, k1)
    expect(a.displaced).toBeNull()
    const c = putCond(a.scripts, { list: rootPath('s'), i: 0 }, k2)
    expect(c.displaced).toBe(k1)
    const d = takeCond(c.scripts, { list: rootPath('s'), i: 0 })
    expect(d.taken).toBe(k2)
    expect(d.scripts[0].blocks[0].cond).toBeNull()
  })

  it('nothing goes below "sempre" or "pare todos", and an ending stack cannot go in the middle', () => {
    const list = [b('flag'), b('forever', { body: [] })]
    expect(canInsert(list, 2, [b('show')])).toBe(false)
    expect(canInsert([b('show'), b('hide')], 1, [b('stop', { args: { what: 'all' } })])).toBe(false)
    expect(canInsert([b('show'), b('hide')], 2, [b('stop', { args: { what: 'all' } })])).toBe(true)
    expect(canInsert([b('show')], 1, [b('stop', { args: { what: 'others' } })])).toBe(true)
  })

  it('dropping a stack on top of a script joins them where the stack was', () => {
    const r = prependTo(sample(), 's', [b('hide')], 10, -20)
    expect(ops(r[0].blocks)?.[0]).toBe('hide')
    expect(r[0].y).toBe(-20)
  })

  it('setArg changes only the path to the block (others stay the same objects)', () => {
    const s = sample()
    const id = s[0].blocks[2].body![0].id
    const next = setArg(s, id, 'steps', 5)
    expect(next[0].blocks[2].body![0].args).toEqual({ steps: 5 })
    expect(next[0].blocks[0]).toBe(s[0].blocks[0])
  })

  it('a loose hexagon block survives saving', () => {
    const s: Script[] = [{ id: 'q', x: 5, y: 5, blocks: [b('keyPressed', { args: { key: 'a' } })] }]
    expect(parseScripts(JSON.parse(JSON.stringify(s)))[0].blocks[0].op).toBe('keyPressed')
  })
})
