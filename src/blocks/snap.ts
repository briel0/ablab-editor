// Which slot a dragged round or hexagon block goes into. Much more forgiving
// than Scratch, on purpose: kids miss its single hot spot.

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Extra room around a slot, in block units. */
export const SLOT_MARGIN = 12

/**
 * The slot under the mouse wins (the smallest one, so a slot inside another is
 * reachable). Failing that, the one the dragged block covers the most.
 */
export function pickSlot<T extends Rect>(slots: readonly T[], dragged: Rect, px: number, py: number): T | null {
  let under: T | null = null
  let covered: T | null = null
  let best = 0
  let bestD = Infinity
  for (const s of slots) {
    const x = s.x - SLOT_MARGIN
    const y = s.y - SLOT_MARGIN
    const w = s.w + 2 * SLOT_MARGIN
    const h = s.h + 2 * SLOT_MARGIN
    if (px >= x && px <= x + w && py >= y && py <= y + h) {
      if (!under || s.w * s.h < under.w * under.h) under = s
      continue
    }
    const ow = Math.min(x + w, dragged.x + dragged.w) - Math.max(x, dragged.x)
    const oh = Math.min(y + h, dragged.y + dragged.h) - Math.max(y, dragged.y)
    if (ow <= 0 || oh <= 0) continue
    const share = (ow * oh) / (w * h)
    // Ties (a wide block over two slots): the one nearer its left end, where Scratch plugs.
    const d = Math.hypot(dragged.x - s.x, dragged.y + dragged.h / 2 - (s.y + s.h / 2))
    if (share > best + 0.01 || (share > best - 0.01 && d < bestD)) {
      covered = s
      best = share
      bestD = d
    }
  }
  return under ?? covered
}
