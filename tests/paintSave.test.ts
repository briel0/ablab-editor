import { BoxGeometry, SphereGeometry } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildAtlas } from '../src/paint/atlas'
import { clonePaint, createPaint, decodePixels, encodePixels, signatureOf } from '../src/paint/paints'
import { parseWorld } from '../src/persistence'
import { useStore } from '../src/store'

const block = (id: string, extra = {}) => ({
  id, kind: 'part', shape: 'block', name: 'Bloco', color: '#ff0000',
  position: [0, 1, 0], rotation: [0, 0, 0], scale: [2, 2, 2], anchored: false, ...extra,
})

async function skin() {
  const pixels = new Uint8Array(512 * 512 * 4)
  pixels.set([10, 20, 30, 255], 1000)
  pixels.set([40, 50, 60, 0], 2000) // color under zero alpha must survive
  return { pixels, data: await encodePixels(pixels) }
}

describe('saved paint', () => {
  it('comes back exactly, small', async () => {
    const { pixels, data } = await skin()
    const out = new Uint8Array(pixels.length)
    await decodePixels(data, out)
    expect(out).toEqual(pixels)
    expect(data.length).toBeLessThan(5000)
    await expect(decodePixels(data, new Uint8Array(16))).rejects.toThrow()
  })

  it('opens with its objects, one skin for the copies', async () => {
    const { pixels, data } = await skin()
    const paint = { layoutScale: [2, 2, 2], triangles: 12, data }
    const w = parseWorld({ app: 'ablab', version: 3, objects: [block('a', { paint: 0 }), block('b', { paint: 0 }), block('c')], paints: [paint] })!
    expect(Object.keys(w.paints)).toEqual(['a', 'b'])
    expect(w.paints.a).toBe(w.paints.b)
    expect(w.paints.a.shared).toBe(true)
    expect(w.dropped).toBe(0)
    await w.paints.a.ready
    expect(w.paints.a.pixels).toEqual(pixels)
  })

  it('keeps the object and reports a broken paint', () => {
    const w = parseWorld({ app: 'ablab', version: 3, objects: [block('a', { paint: 7 })], paints: [] })!
    expect(w.order).toEqual(['a'])
    expect(w.paints).toEqual({})
    expect(w.dropped).toBe(1)
  })

  it('opens older files', () => {
    expect(parseWorld({ app: 'ablab', version: 2, objects: [block('a')] })!.paints).toEqual({})
  })
})

describe('paint in the world', () => {
  const load = () => {
    const w = parseWorld({ app: 'ablab', version: 3, objects: [block('a')] })!
    useStore.getState().loadWorld({ objects: w.objects, order: w.order })
    const paint = createPaint(signatureOf(w.objects.a), [2, 2, 2], 12)
    useStore.getState().setPaint('a', paint)
    return paint
  }

  it('goes to copies, shared until changed', () => {
    const paint = load()
    const { id: _, ...rest } = useStore.getState().objects.a
    const id = useStore.getState().add(rest, undefined, paint)!
    expect(useStore.getState().paints[id]).toBe(paint)
    const copy = clonePaint(paint)
    copy.pixels[0] = 9
    expect(paint.pixels[0]).toBe(0)
  })

  it('comes back with a delete or a new world undone', () => {
    const paint = load()
    useStore.getState().remove(['a'])
    useStore.getState().undo()
    expect(useStore.getState().paints.a).toBe(paint)
    useStore.getState().replaceWorld({ objects: {}, order: [] })
    expect(useStore.getState().paints).toEqual({})
    useStore.getState().undo()
    expect(useStore.getState().paints.a).toBe(paint)
  })
})

// Saved paint is only pixels: if the layout changes, it lands somewhere else.
// If this fails, the change needs a way to open the old layout.
describe('skin layout', () => {
  const print = (positions: ArrayLike<number>) =>
    buildAtlas(positions).uv.reduce((h, v, i) => (h * 31 + Math.round(v * 2048) + i) % 1000000007, 7)

  it('has not changed', () => {
    vi.setConfig({ testTimeout: 20000 })
    expect([
      print(new BoxGeometry(2, 3, 4).toNonIndexed().attributes.position.array),
      print(new SphereGeometry(1, 16, 12).toNonIndexed().attributes.position.array),
    ]).toMatchInlineSnapshot(`
      [
        174311223,
        944432957,
      ]
    `)
  })
})
