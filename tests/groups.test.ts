import { beforeEach, describe, expect, it } from 'vitest'
import { parseWorld } from '../src/persistence'
import { useStore } from '../src/store'
import type { Script } from '../src/blocks/ast'

const part = (name: string) => ({
  kind: 'part' as const, shape: 'block' as const, name, color: '#ff0000',
  position: [0, 1, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number],
  scale: [1, 1, 1] as [number, number, number], anchored: false,
})
const script = (id: string): Script => ({ id, x: 10, y: 0, blocks: [{ id: `${id}-hat`, op: 'flag' }] })

const s = () => useStore.getState()
const idsOn = (actor: string) => (s().scripts[actor] ?? []).map((x) => x.id)

let a: string, b: string, c: string
beforeEach(() => {
  s().loadWorld({ objects: {}, order: [] })
  a = s().add(part('a'))!
  b = s().add(part('b'))!
  c = s().add(part('c'))!
  s().setScripts(a, [script('sa')])
  s().setScripts(b, [script('sb')])
})

const glueAll = () => {
  s().select(a)
  s().glue(b)
  s().glue(c)
}

describe('Grudar', () => {
  it('makes one actor, led by the first piece', () => {
    glueAll()
    expect(s().order.map((id) => s().objects[id].group)).toEqual([a, a, a])
    expect(idsOn(a)).toEqual(['sa', 'sb'])
    expect(s().scripts[b]).toBeUndefined()
    expect(s().selectedId).toBe(a)
  })

  it('gives each piece its stacks back on undo, keeping later edits', () => {
    s().select(a)
    s().glue(b)
    s().setScripts(a, [...s().scripts[a], script('new')])
    s().undo()
    expect(s().objects[b].group).toBeUndefined()
    expect(s().scripts[b]).toEqual([script('sb')])
    expect(idsOn(a)).toEqual(['sa', 'new'])
    s().redo()
    expect(idsOn(a)).toEqual(['sa', 'new', 'sb'])
  })

  it('selects the set on a click, and one piece after diving', () => {
    glueAll()
    s().select(null)
    s().select(c)
    expect([s().selectedId, s().piece]).toEqual([a, false])
    s().dive(c)
    expect([s().selectedId, s().piece]).toEqual([c, true])
    s().select(b)
    expect([s().selectedId, s().piece]).toEqual([b, true])
  })

  it('passes the blocks on when the leader leaves alone', () => {
    glueAll()
    s().dive(a)
    s().unglue()
    expect(s().objects[a].group).toBeUndefined()
    expect(s().scripts[a]).toBeUndefined()
    expect([s().objects[b].group, s().objects[c].group]).toEqual([b, b])
    expect(idsOn(b)).toEqual(['sa', 'sb'])
    s().undo()
    expect(idsOn(a)).toEqual(['sa', 'sb'])
  })

  it('takes the whole set apart, leaving the blocks with the leader', () => {
    glueAll()
    s().unglue()
    expect(s().order.some((id) => s().objects[id].group)).toBe(false)
    expect(idsOn(a)).toEqual(['sa', 'sb'])
  })

  it('stops being a set with one piece left', () => {
    s().select(a)
    s().glue(b)
    s().remove([a])
    expect(s().objects[b].group).toBeUndefined()
    expect(idsOn(b)).toEqual(['sa', 'sb'])
    s().undo()
    expect(s().objects[b].group).toBe(a)
    expect(idsOn(a)).toEqual(['sa', 'sb'])
  })

  it('does not glue a locked piece', () => {
    s().update(b, { anchored: true })
    s().select(a)
    s().glue(b)
    expect(s().objects[a].group).toBeUndefined()
  })

  it('copies a set as a new set', () => {
    glueAll()
    const copy = s().addMany(s().order.map((id) => ({ obj: part(id), scripts: s().scripts[id] })), true)!
    expect(s().order.slice(3).map((id) => s().objects[id].group)).toEqual([copy, copy, copy])
    expect(idsOn(copy)).toHaveLength(2)
  })

  it('opens saved sets, and drops broken ones', () => {
    const file = (objects: unknown[]) => parseWorld({ app: 'ablab', version: 5, savedAt: '', objects })!.objects
    const saved = file([
      { ...part('x'), id: 'x', group: 'gone' },
      { ...part('y'), id: 'y', group: 'gone' },
      { ...part('z'), id: 'z', group: 'z' },
    ])
    expect([saved.x.group, saved.y.group, saved.z.group]).toEqual(['x', 'x', undefined])
  })
})
