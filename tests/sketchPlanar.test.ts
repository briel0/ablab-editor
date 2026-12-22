import { describe, expect, it } from 'vitest'
import { addStroke, combine, profileArea } from '../src/scene/sketchPlanar'
import type { Segment } from '../src/scene/sketchPlanar'
import { outline } from '../src/scene/sketchShapes'
import type { Draft } from '../src/scene/sketchShapes'
import type { P2, Profile } from '../src/scene/sketchGeometry'

const path = (...p: P2[]) => p.slice(1).map((b, i): Segment => [p[i], b])

/** Draws the strokes one after the other. */
function draw(strokes: Segment[][], cut = false, start: Profile = []) {
  let shapes = start
  let lines: Segment[] = []
  for (const s of strokes) ({ shapes, lines } = addStroke(shapes, lines, s, cut)!)
  return { shapes, lines, area: profileArea(shapes) }
}

const sides = [path([0, 0], [2, 0]), path([2, 0], [2, 2]), path([2, 2], [0, 2]), path([0, 2], [0, 0])]
const square: Profile = [[[[0, 0], [2, 0], [2, 2], [0, 2]]]]

describe('open lines closing into shapes', () => {
  it('waits for the ends to meet, then closes', () => {
    expect(draw(sides.slice(0, 3)).area).toBe(0)
    const d = draw(sides)
    expect(d.area).toBeCloseTo(4)
    expect(d.lines).toHaveLength(0)
  })

  it('closes a second square against a side of the first', () => {
    expect(draw([...sides, path([2, 0], [4, 0], [4, 2], [2, 2])]).area).toBeCloseTo(8)
  })

  it('fills both halves when a diagonal came first', () => {
    expect(draw([path([0, 0], [2, 2]), ...sides]).area).toBeCloseTo(4)
  })

  it('connects in the middle of a side', () => {
    expect(draw([path([2, 0.5], [3, 0.5], [3, 1.5], [2, 1.5])], false, square).area).toBeCloseTo(5)
  })

  it('connects where lines cross (a hash)', () => {
    const d = draw([path([1, 0], [1, 4]), path([3, 0], [3, 4]), path([0, 1], [4, 1]), path([0, 3], [4, 3])])
    expect(d.area).toBeCloseTo(4)
    expect(d.lines).toHaveLength(8) // the ends sticking out
  })

  it('fills every cell of a grid', () => {
    const grid = [0, 1, 2].flatMap((n) => [path([0, n], [2, n]), path([n, 0], [n, 2])])
    expect(draw(grid).area).toBeCloseTo(4)
  })

  it('makes two triangles of a bowtie, and nothing of a flat one', () => {
    expect(draw([path([0, 0], [2, 2], [2, 0], [0, 2], [0, 0])]).area).toBeCloseTo(2)
    expect(draw([path([0, 0], [2, 0], [4, 0], [0, 0])]).area).toBe(0)
  })

  it('keeps a bad outline from blocking a good one', () => {
    expect(draw([path([5, 5], [7, 5], [9, 5], [5, 5]), ...sides]).area).toBeCloseTo(4)
  })

  it('leaves tails and repeated lines alone', () => {
    const d = draw([...sides, path([2, 2], [3, 3]), path([3, 3], [2, 2])])
    expect(d.area).toBeCloseTo(4)
  })

  it('cuts a hole drawn inside, and only the corner leaned on a side', () => {
    const big: Profile = [[[[0, 0], [6, 0], [6, 6], [0, 6]]]]
    expect(draw([path([2, 2], [4, 2], [4, 4], [2, 4], [2, 2])], true, big).area).toBeCloseTo(32)
    expect(draw([path([0, 2], [2, 0])], true, big).area).toBeCloseTo(34)
  })
})

describe('join and cut', () => {
  it('never throws, however the ready shapes pile up', () => {
    let seed = 3
    const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    let failed = 0
    for (let run = 0; run < 600; run++) {
      let shapes: Profile = []
      for (let i = 0; i < 12; i++) {
        const c: P2 = [r(13) - 6, r(9) - 4], k = r(3), size = 1 + r(5)
        const d: Draft = k === 0 ? { kind: 'rect', a: c, c: [c[0] + size, c[1] + size] } : { kind: k === 1 ? 'circle' : 'polygon', center: c, r: size }
        const next = combine(shapes, [outline(d, 3 + r(10))], shapes.length > 0 && r(2) === 0)
        if (next) shapes = next
        else failed++
      }
    }
    expect(failed).toBe(0)
  }, 60000)
})
