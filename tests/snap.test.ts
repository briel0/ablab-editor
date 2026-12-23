import { describe, expect, it } from 'vitest'
import { pickSlot, SLOT_MARGIN } from '../src/blocks/snap'

const a = { id: 'a', x: 0, y: 0, w: 40, h: 32 }
const c = { id: 'c', x: 120, y: 0, w: 40, h: 32 }
const far = { x: 900, y: 900, w: 80, h: 40 }

describe('pickSlot', () => {
  it('takes the slot under the mouse, with room around it', () => {
    expect(pickSlot([a, c], far, 130, 10)).toBe(c)
    expect(pickSlot([a, c], far, 40 + SLOT_MARGIN - 1, 10)).toBe(a)
    expect(pickSlot([a, c], far, 80, 10)).toBeNull()
  })

  it('prefers the inner of two slots under the mouse', () => {
    const outer = { id: 'outer', x: -20, y: -10, w: 200, h: 56 }
    expect(pickSlot([outer, a], far, 20, 10)).toBe(a)
    expect(pickSlot([a, outer], far, 20, 10)).toBe(a)
  })

  it('takes a slot the block only touches, the most covered one', () => {
    expect(pickSlot([a, c], { x: 40, y: 25, w: 100, h: 40 }, 900, 900)).toBe(c)
    expect(pickSlot([a, c], { x: -60, y: 0, w: 80, h: 40 }, 900, 900)).toBe(a)
    expect(pickSlot([a, c], { x: 60, y: 100, w: 40, h: 40 }, 900, 900)).toBeNull()
  })
})
