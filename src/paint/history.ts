// Undo of the paint: only the squares of the skin a stroke changed are kept.

const TILE = 32
export const PAINT_HISTORY_LIMIT = 30

/** What the skin had in the squares that changed, by square number. */
export type Step = Map<number, Uint8Array>

function copyTile(pixels: Uint8Array, size: number, tile: number): Uint8Array {
  const across = size / TILE
  const x = (tile % across) * TILE, y = Math.floor(tile / across) * TILE
  const out = new Uint8Array(TILE * TILE * 4)
  for (let row = 0; row < TILE; row++) {
    const from = ((y + row) * size + x) * 4
    out.set(pixels.subarray(from, from + TILE * 4), row * TILE * 4)
  }
  return out
}

/** The step that turns `after` back into `before`, or null if nothing changed. */
export function diff(before: Uint8Array, after: Uint8Array, size: number): Step | null {
  const a = new Uint32Array(before.buffer), b = new Uint32Array(after.buffer)
  const step: Step = new Map()
  const across = size / TILE
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue
    const tile = Math.floor(Math.floor(i / size) / TILE) * across + Math.floor((i % size) / TILE)
    if (!step.has(tile)) step.set(tile, copyTile(before, size, tile))
  }
  return step.size ? step : null
}

/** Applies a step and returns the one that reverses it. */
export function swap(pixels: Uint8Array, size: number, step: Step): Step {
  const back: Step = new Map()
  const across = size / TILE
  for (const [tile, data] of step) {
    back.set(tile, copyTile(pixels, size, tile))
    const x = (tile % across) * TILE, y = Math.floor(tile / across) * TILE
    for (let row = 0; row < TILE; row++)
      pixels.set(data.subarray(row * TILE * 4, (row + 1) * TILE * 4), ((y + row) * size + x) * 4)
  }
  return back
}
