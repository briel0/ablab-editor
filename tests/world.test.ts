import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importWorld, parseWorld } from '../src/persistence'
import { useStore } from '../src/store'
import type { Script } from '../src/blocks/ast'

const block = (id: string) => ({
  id, kind: 'part', shape: 'block', name: 'Bloco', color: '#ff0000',
  position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1], anchored: false,
})
const spin: Script[] = [{ id: 's1', x: 0, y: 0, blocks: [{ id: 'b1', op: 'flag' }, { id: 'b2', op: 'forever', body: [{ id: 'b3', op: 'turnRight', args: { deg: 5 } }] }] }]

describe('parseWorld', () => {
  it('opens version 1 files (no scripts)', () => {
    const w = parseWorld({ app: 'ablab', version: 1, savedAt: '', objects: [block('a')] })
    expect(w?.order).toEqual(['a'])
    expect(w?.scripts).toEqual({})
  })

  it('reads the scripts of each object', () => {
    const w = parseWorld({ app: 'ablab', version: 2, savedAt: '', objects: [{ ...block('a'), scripts: spin }, block('b')] })
    expect(w?.scripts).toEqual({ a: spin })
    expect(w?.objects.a).not.toHaveProperty('scripts')
  })

  it('refuses files from a newer version', () => {
    expect(parseWorld({ app: 'ablab', version: 99, savedAt: '', objects: [] })).toBeNull()
  })
})

describe('importWorld (the Abrir button)', () => {
  const file = (objects: unknown[]) =>
    new File([JSON.stringify({ app: 'ablab', version: 3, savedAt: '', objects })], 'castelo.json')

  it('opens a normal sized file', async () => {
    importWorld(file([block('opened')]))
    await vi.waitFor(() => expect(useStore.getState().order).toEqual(['opened']))
    expect(useStore.getState().worldName).toBe('castelo')
  })

  it('refuses a huge file without reading it', () => {
    const text = vi.fn()
    importWorld({ name: 'x.json', size: 90_000_000, text } as unknown as File)
    expect(text).not.toHaveBeenCalled()
  })
})

describe('store: scripts and undo', () => {
  beforeEach(() => {
    const w = parseWorld({ app: 'ablab', version: 2, savedAt: '', objects: [{ ...block('a'), scripts: spin }] })!
    useStore.getState().loadWorld({ objects: w.objects, order: w.order }, w.scripts)
  })

  it("the world's undo never changes blocks", () => {
    const s = useStore.getState()
    s.update('a', { color: '#00ff00' })
    s.setScripts('a', [])
    s.undo()
    expect(useStore.getState().objects.a.color).toBe('#ff0000')
    expect(useStore.getState().scripts.a).toBeUndefined()
  })

  it('undoing a delete brings the object back with its blocks', () => {
    const s = useStore.getState()
    s.remove(['a'])
    s.undo()
    expect(useStore.getState().scripts.a).toEqual(spin)
  })

  it('duplicating copies the blocks with new ids', () => {
    const id = useStore.getState().add({ ...block('x'), kind: 'part', shape: 'block', position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } as never, spin)!
    const copy = useStore.getState().scripts[id]
    expect(copy).toHaveLength(1)
    expect(copy[0].blocks[0].id).not.toBe('b1')
  })

  it('replacing the world is undone together with its scripts', () => {
    const s = useStore.getState()
    s.replaceWorld({ objects: {}, order: [] })
    expect(useStore.getState().scripts).toEqual({})
    useStore.getState().undo()
    expect(useStore.getState().scripts.a).toEqual(spin)
    useStore.getState().redo()
    expect(useStore.getState().scripts).toEqual({})
  })

  it('ignores scripts for objects that do not exist', () => {
    useStore.getState().setScripts('nope', spin)
    expect(useStore.getState().scripts.nope).toBeUndefined()
  })
})
