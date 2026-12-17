import { Box3, MathUtils, Vector3 } from 'three'
import type { Object3D } from 'three'
import { sceneApi } from './sceneApi'
import { LOCALE, t } from '../i18n'

// Tinkercad-style live numbers next to the object while it is being changed.
// Writes straight to a DOM element: no React state per frame (performance rule 6).

let el: HTMLDivElement | null = null
export function setReadoutElement(e: HTMLDivElement | null) {
  el = e
}

export const fmt = (n: number, digits = 2) =>
  (Math.abs(n) < 0.005 ? 0 : n).toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })
const signed = (n: number, digits = 2) => (n > 0.005 ? '+' : '') + fmt(n, digits)
const deg = (r: number) => Math.round(MathUtils.radToDeg(r))

const AXES = ['x', 'y', 'z'] as const
const span = (axis: string, text: string) => `<span class="ax ax-${axis}">${axis.toUpperCase()}</span> ${text}`

export interface TransformStart {
  position: Vector3
  rotation: Vector3
  scale: Vector3
}

export function captureStart(o: Object3D): TransformStart {
  return {
    position: o.position.clone(),
    rotation: new Vector3(o.rotation.x, o.rotation.y, o.rotation.z),
    scale: o.scale.clone(),
  }
}

/** Size of the object in world units: unit base size (userData.baseSize) × scale. */
export function sizeOf(o: Object3D): Vector3 {
  const base = (o.userData.baseSize as Vector3 | undefined) ?? new Vector3(1, 1, 1)
  return base.clone().multiply(o.scale)
}

export type ReadoutMode = 'move' | 'rotate' | 'scale' | 'drag'

/**
 * Which axes to show: the gizmo handle's own axes when it is a single axis
 * or plane (e.g. 'Y', 'XZ'); otherwise only the axes that actually changed.
 */
function axesFor(o: Object3D, mode: ReadoutMode, start: TransformStart, hint: string | null) {
  if (hint && /^[XYZ]{1,2}$/.test(hint)) return AXES.filter((a) => hint.includes(a.toUpperCase()))
  const changed = AXES.filter((a) => {
    if (mode === 'rotate') return deg(o.rotation[a]) !== deg(start.rotation[a])
    if (mode === 'scale') return Math.abs(o.scale[a] - start.scale[a]) > 1e-4
    return Math.abs(o.position[a] - start.position[a]) > 0.005
  })
  if (changed.length) return changed
  return mode === 'drag' ? AXES.filter((a) => a !== 'y') : AXES
}

export function showReadout(
  o: Object3D,
  mode: ReadoutMode,
  start: TransformStart,
  axisHint: string | null = null,
  rotDeltaDeg?: number,
  note?: string,
) {
  if (!el) return
  let html = ''
  const axes = axesFor(o, mode, start, axisHint)
  if (mode === 'move' || mode === 'drag') {
    const rows = axes.map((a) => {
      const d = o.position[a] - start.position[a]
      const delta = Math.abs(d) > 0.005 ? ` <em>(${signed(d)})</em>` : ''
      return `<div>${span(a, fmt(o.position[a]))}${delta}</div>`
    })
    html = `<b>${t('Posição')}</b>${rows.join('')}`
  } else if (mode === 'rotate') {
    const rows = axes.map((a) => {
      // Wrap to (-180, 180] so crossing the ±180 seam doesn't read as a jump.
      const d =
        rotDeltaDeg !== undefined
          ? Math.round(rotDeltaDeg)
          : ((((deg(o.rotation[a]) - deg(start.rotation[a])) % 360) + 540) % 360) - 180
      const delta = d !== 0 ? ` <em>(${d > 0 ? '+' : ''}${d}°)</em>` : ''
      return `<div>${span(a, `${deg(o.rotation[a])}°`)}${delta}</div>`
    })
    html = `<b>${t('Rotação')}</b>${rows.join('')}`
  } else {
    const size = sizeOf(o)
    const rows = axes.map((a) => {
      const pct = Math.round((o.scale[a] / start.scale[a]) * 100)
      const delta = pct !== 100 ? ` <em>(${pct}%)</em>` : ''
      return `<div>${span(a, fmt(size[a]))}${delta}</div>`
    })
    html = `<b>${t('Tamanho')}</b>${rows.join('')}`
  }
  if (note) html += `<small>${note}</small>`
  el.innerHTML = html
  place(o)
  el.style.display = 'block'
}

/** Free-form label next to a world point (used by the draw tool). */
export function showReadoutAt(html: string, at: Vector3) {
  const cam = sceneApi.camera
  const canvas = sceneApi.canvas
  if (!el || !cam || !canvas) return
  el.innerHTML = html
  el.style.display = 'block'
  p.copy(at).project(cam)
  const w = canvas.clientWidth, h = canvas.clientHeight
  const x = Math.min(((p.x + 1) / 2) * w + 18, w - el.offsetWidth - 8)
  const y = Math.max(8, Math.min(((1 - p.y) / 2) * h - el.offsetHeight / 2, h - el.offsetHeight - 8))
  el.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`
}

export function hideReadout() {
  if (el) el.style.display = 'none'
}

const box = new Box3()
const p = new Vector3()

// Pin the label just right of the object's on-screen bounds.
function place(o: Object3D) {
  const cam = sceneApi.camera
  const canvas = sceneApi.canvas
  if (!el || !cam || !canvas) return
  box.setFromObject(o)
  let maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const w = canvas.clientWidth, h = canvas.clientHeight
  const x = Math.min(((maxX + 1) / 2) * w + 16, w - el.offsetWidth - 8)
  const y = Math.max(8, Math.min(((1 - (maxY + minY) / 2) / 2) * h - el.offsetHeight / 2, h - el.offsetHeight - 8))
  el.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`
}
