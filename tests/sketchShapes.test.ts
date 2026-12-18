import { describe, expect, it } from 'vitest'
import { dragHandle, draftFrom, handles, inside, moveDraft, outline } from '../src/scene/sketchShapes'

describe('loose shape in the Draw tool', () => {
  const circle = draftFrom('circle', [2, 3], [5, 3.2], 1)

  it('a circle takes its radius from the grid and moves as a whole', () => {
    expect(circle).toEqual({ kind: 'circle', center: [2, 3], r: 3 })
    expect(moveDraft(circle, 1, -2)).toEqual({ kind: 'circle', center: [3, 1], r: 3 })
    expect(inside([2, 3], outline(circle, 6))).toBe(true)
    expect(inside([6, 3], outline(circle, 6))).toBe(false)
  })

  it('the center handle moves a circle, the others resize it', () => {
    expect(dragHandle(circle, 0, [0, 0], 1)).toEqual({ kind: 'circle', center: [0, 0], r: 3 })
    expect(dragHandle(circle, 2, [7, 3], 1)).toEqual({ kind: 'circle', center: [2, 3], r: 5 })
    expect(dragHandle(circle, 2, [2, 3], 1)).toBe(circle) // never shrinks to nothing
  })

  it('pulling a rectangle corner keeps the opposite one', () => {
    const rect = draftFrom('rect', [0, 0], [4, 2], 1)
    for (let i = 0; i < 4; i++) {
      const pulled = outline(dragHandle(rect, i, [9, 9], 1), 6)
      expect(pulled).toContainEqual(handles(rect, 6)[(i + 2) % 4])
      expect(pulled).toContainEqual([9, 9])
    }
  })

  it('a free shape moves one point at a time', () => {
    const d = { kind: 'lines' as const, pts: [[0, 0], [4, 0], [4, 4]] as [number, number][] }
    expect(outline(dragHandle(d, 1, [6, 1], 1), 6)).toEqual([[0, 0], [6, 1], [4, 4]])
  })
})
