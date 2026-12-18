import type { Atlas } from './atlas'

// The brush is a ball in 3D: every texel inside it gets the paint. `pixels`
// is the skin, RGBA; alpha 0 = the object's own color shows through.

export type RGB = [number, number, number]

/**
 * One piece of stroke from `from` to `p` (the same point = a dot), on a surface
 * facing `n`. `color` null erases. Surfaces facing away are skipped, so paint
 * does not go through thin parts.
 */
export function dab(
  atlas: Atlas, pixels: Uint8Array, p: ArrayLike<number>, n: ArrayLike<number>, radius: number, color: RGB | null,
  from: ArrayLike<number> = p,
) {
  const { spheres, normals, firstChunk, first, texels, points, texelSize } = atlas
  // Soft edge one texel wide; a margin beyond it gets the color with alpha 0,
  // so filtering between painted and empty texels does not darken the edge.
  const reach = radius + texelSize * 2
  const solid2 = Math.max(0, radius - texelSize / 2) ** 2
  const ax = from[0], ay = from[1], az = from[2]
  const sx = p[0] - ax, sy = p[1] - ay, sz = p[2] - az
  const length2 = sx * sx + sy * sy + sz * sz
  const half = Math.sqrt(length2) / 2
  const mx = ax + sx / 2, my = ay + sy / 2, mz = az + sz / 2
  for (let t = 0; t < firstChunk.length - 1; t++) {
    if (normals[t * 3] * n[0] + normals[t * 3 + 1] * n[1] + normals[t * 3 + 2] * n[2] < -0.3) continue
    for (let c = firstChunk[t]; c < firstChunk[t + 1]; c++) {
      const s = c * 4
      const cx = spheres[s] - mx, cy = spheres[s + 1] - my, cz = spheres[s + 2] - mz
      const limit = reach + half + spheres[s + 3]
      if (cx * cx + cy * cy + cz * cz > limit * limit) continue
      for (let i = first[c]; i < first[c + 1]; i++) {
        const o = texels[i] * 4
        // Already exactly this paint (most of a stroke overlaps itself): skip.
        if (color && pixels[o + 3] === 255 && pixels[o] === color[0] && pixels[o + 1] === color[1] && pixels[o + 2] === color[2])
          continue
        // Distance to the nearest point of the segment.
        let dx = points[i * 3] - ax, dy = points[i * 3 + 1] - ay, dz = points[i * 3 + 2] - az
        const k0 = length2 ? Math.min(1, Math.max(0, (dx * sx + dy * sy + dz * sz) / length2)) : 0
        dx -= sx * k0
        dy -= sy * k0
        dz -= sz * k0
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 > reach * reach) continue
        const cover = d2 <= solid2 ? 1 : Math.min(1, Math.max(0, (radius - Math.sqrt(d2)) / texelSize + 0.5))
        const alpha = pixels[o + 3] / 255
        if (!color) {
          pixels[o + 3] = Math.round(Math.min(alpha, 1 - cover) * 255)
          continue
        }
        // Where nothing was painted the color goes in whole; over paint it mixes.
        const k = alpha === 0 ? 1 : cover
        pixels[o] += (color[0] - pixels[o]) * k
        pixels[o + 1] += (color[1] - pixels[o + 1]) * k
        pixels[o + 2] += (color[2] - pixels[o + 2]) * k
        pixels[o + 3] = Math.round(Math.max(alpha, cover) * 255)
      }
    }
  }
}
