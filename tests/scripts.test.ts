import { describe, expect, it } from 'vitest'
import { cloneScripts, countBlocks, parseScripts, SELF } from '../src/blocks/ast'
import type { Script } from '../src/blocks/ast'
import { BLOCKS_PER_ACTOR_MAX } from '../src/config'

const car: Script[] = [
  {
    id: 's1',
    x: 10,
    y: 20,
    blocks: [
      { id: 'b1', op: 'flag' },
      {
        id: 'b2',
        op: 'forever',
        body: [
          {
            id: 'b3',
            op: 'if',
            cond: { id: 'b4', op: 'keyPressed', args: { key: 'up' } },
            body: [{ id: 'b5', op: 'move', args: { steps: 0.2 } }],
          },
          { id: 'b6', op: 'pointTo', args: { target: SELF } },
        ],
      },
    ],
  },
]

describe('parseScripts', () => {
  it('keeps a valid script as it is', () => {
    expect(parseScripts(JSON.parse(JSON.stringify(car)))).toEqual(car)
  })

  it('reads anything that is not a list as no scripts', () => {
    for (const bad of [undefined, null, 3, 'x', {}]) expect(parseScripts(bad)).toEqual([])
  })

  it('drops unknown blocks but keeps the rest of the actor', () => {
    const got = parseScripts([
      { id: 'a', x: 0, y: 0, blocks: [{ id: 'x', op: 'flag' }, { id: 'y', op: 'hack' }, { id: 'z', op: 'show' }] },
    ])
    expect(got[0].blocks.map((b) => b.op)).toEqual(['flag', 'show'])
  })

  it('fixes bad arguments with defaults and clamps numbers', () => {
    const [s] = parseScripts([
      { blocks: [{ op: 'move', args: { steps: 1e99 } }, { op: 'key', args: { key: 'F13' } }, { op: 'setColor', args: { color: 'red' } }] },
    ])
    // A hat only at the top: the 'key' hat in the middle is dropped.
    expect(s.blocks.map((b) => b.op)).toEqual(['move', 'setColor'])
    expect(s.blocks[0].args).toEqual({ steps: 1e6 })
    expect(s.blocks[1].args).toEqual({ color: '#a3a2a5' })
  })

  it('only takes hexagon blocks in the condition slot, and no hexagons in stacks', () => {
    const [s] = parseScripts([
      { blocks: [{ op: 'if', cond: { op: 'move' }, body: [{ op: 'keyPressed' }, { op: 'show' }] }] },
    ])
    expect(s.blocks[0].cond).toBeNull()
    expect(s.blocks[0].body!.map((b) => b.op)).toEqual(['show'])
  })

  it('cuts the stack after a cap block', () => {
    const [s] = parseScripts([{ blocks: [{ op: 'stop', args: { what: 'all' } }, { op: 'show' }] }])
    expect(s.blocks.map((b) => b.op)).toEqual(['stop'])
  })

  it('keeps at most BLOCKS_PER_ACTOR_MAX blocks per actor', () => {
    const many = Array.from({ length: BLOCKS_PER_ACTOR_MAX + 50 }, () => ({ op: 'show' }))
    const got = parseScripts([{ blocks: many.slice(0, 100) }, { blocks: many.slice(100) }])
    expect(countBlocks(got)).toBe(BLOCKS_PER_ACTOR_MAX)
  })

  it('survives deep nesting without blowing the stack', () => {
    let deep: unknown = { op: 'show' }
    for (let i = 0; i < 10_000; i++) deep = { op: 'forever', body: [deep] }
    expect(() => parseScripts([{ blocks: [deep] }])).not.toThrow()
  })

  it('gives repeated script ids a new one', () => {
    const got = parseScripts([{ id: 'same', blocks: [{ op: 'show' }] }, { id: 'same', blocks: [{ op: 'hide' }] }])
    expect(new Set(got.map((s) => s.id)).size).toBe(2)
  })
})

describe('cloneScripts', () => {
  it('copies with fresh ids, keeping self and other targets', () => {
    const scripts: Script[] = [
      { id: 's', x: 0, y: 0, blocks: [{ id: 'a', op: 'pointTo', args: { target: 'casa1' } }, ...car[0].blocks] },
    ]
    const copy = cloneScripts(scripts)
    expect(copy[0].id).not.toBe('s')
    expect(copy[0].blocks[0].id).not.toBe('a')
    expect(copy[0].blocks[0].args).toEqual({ target: 'casa1' })
    expect(copy[0].blocks[2].body![1].args).toEqual({ target: SELF })
    expect(countBlocks(copy)).toBe(countBlocks(scripts))
    // Deep: changing the copy does not touch the original.
    copy[0].blocks[0].args!.target = 'x'
    expect(scripts[0].blocks[0].args!.target).toBe('casa1')
  })
})
