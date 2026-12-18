import { BoxGeometry, SphereGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { buildAtlas } from '../src/paint/atlas'
import { dab } from '../src/paint/brush'
import { buildGrid, fill } from '../src/paint/fill'
import { diff, swap } from '../src/paint/history'

const box = () => new BoxGeometry(2, 2, 2).toNonIndexed().attributes.position.array
const painted = (pixels: Uint8Array) => pixels.filter((v, i) => i % 4 === 3 && v === 255).length

describe('paint skin', () => {
  it('lays a box out as six patches without sharing texels', () => {
    const a = buildAtlas(box(), 128)
    expect(a.patches).toBe(6)
    expect(new Set(a.texels).size).toBe(a.texels.length)
    expect(Math.min(...a.uv)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...a.uv)).toBeLessThanOrEqual(1)
  })

  it('handles a sphere', () => {
    const pos = new SphereGeometry(1, 16, 12).toNonIndexed().attributes.position.array
    const a = buildAtlas(pos)
    expect(a.texels.length).toBeGreaterThan(512 * 512 * 0.25)
  })

  it('keeps layers of a fold in different patches', () => {
    // Two connected floors facing up, one above the other.
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [a, b, c, a, c, d].flat()
    const pos = [
      ...quad([0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]),
      ...quad([1, 0, 0], [1, 0, 1], [0, 0.4, 1], [0, 0.4, 0]),
    ]
    expect(buildAtlas(pos, 128).patches).toBe(2)
  })

  it('paints across an edge, only near the brush, and erases', () => {
    const a = buildAtlas(box(), 128)
    const pixels = new Uint8Array(128 * 128 * 4)
    dab(a, pixels, [1, 1, 0], [0, 1, 0], 0.5, [255, 0, 0])
    const sides = new Set<string>()
    for (let t = 0; t < a.firstChunk.length - 1; t++)
      for (let i = a.first[a.firstChunk[t]]; i < a.first[a.firstChunk[t + 1]]; i++)
        if (pixels[a.texels[i] * 4 + 3] === 255) {
          expect(Math.hypot(a.points[i * 3] - 1, a.points[i * 3 + 1] - 1, a.points[i * 3 + 2])).toBeLessThan(0.6)
          sides.add(a.normals.slice(t * 3, t * 3 + 3).join())
        }
    expect(sides.size).toBe(2) // top and right
    dab(a, pixels, [1, 1, 0], [0, 1, 0], 1, null)
    expect(painted(pixels)).toBe(0)
  })

  it('does not go through a thin wall', () => {
    const pos = new BoxGeometry(2, 2, 0.1).toNonIndexed().attributes.position.array
    const a = buildAtlas(pos, 128)
    const pixels = new Uint8Array(128 * 128 * 4)
    dab(a, pixels, [0, 0, 0.05], [0, 0, 1], 0.4, [0, 255, 0])
    for (let i = 0; i < a.texels.length; i++)
      if (pixels[a.texels[i] * 4 + 3]) expect(a.points[i * 3 + 2]).toBeGreaterThan(0)
  })
})

describe('bucket', () => {
  it('fills one face of a block, stopping at its edges and at strokes', () => {
    const a = buildAtlas(box(), 128)
    const grid = buildGrid(a)
    const pixels = new Uint8Array(128 * 128 * 4)
    const base = new Uint8Array(a.texels.length * 3).fill(200)
    // A stripe splits the top face in two.
    dab(a, pixels, [0, 1, 1], [0, 1, 0], 0.2, [255, 0, 0], [0, 1, -1])
    const top = (x: number) => [...a.points.keys()].findIndex((i) => i % 3 === 0 && a.points[i + 1] === 1 && Math.abs(a.points[i] - x) < 0.05 && Math.abs(a.points[i + 2]) < 0.05) / 3
    fill(a, grid, pixels, base, top(0.6), [0, 0, 255])
    const blue = [...a.texels.keys()].filter((i) => pixels[a.texels[i] * 4 + 2] === 255)
    expect(blue.length).toBeGreaterThan(100)
    for (const i of blue) {
      expect(a.points[i * 3 + 1]).toBeCloseTo(1, 5) // only the top
      expect(a.points[i * 3]).toBeGreaterThan(-0.1) // only this side of the stripe
    }
  })
})

describe('undo', () => {
  it('goes back and forth', () => {
    const before = new Uint8Array(128 * 128 * 4)
    const pixels = before.slice()
    pixels.set([1, 2, 3, 255], 5000 * 4)
    const after = pixels.slice()
    const step = diff(before, pixels, 128)!
    const redo = swap(pixels, 128, step)
    expect(pixels).toEqual(before)
    swap(pixels, 128, redo)
    expect(pixels).toEqual(after)
  })
})
