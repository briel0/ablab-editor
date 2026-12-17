import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Spherical, Vector3 } from 'three'
import { useStore } from '../store'
import { stopCameraAnim, viewPivot } from '../scene/cameraViews'

// Dev only (`/?medir`): numbers for the performance budget in CLAUDE.md.
// Lives inside the Canvas to read renderer.info, but writes a plain DOM panel
// (no React state per frame, rule 6). The production build never includes it.

const BENCH_MS = 10_000
// Always the same orbit, so runs compare: around the world center, far and
// high enough to see the whole stress world (worst case for draw calls).
const BENCH_TARGET = new Vector3(0, 0, 0)
const BENCH_RADIUS = 60
const BENCH_PHI = 0.95 // radians from straight down

interface Bench {
  start: number
  frames: number[] // frame intervals, ms
  maxCalls: number
  maxTris: number
}

export default function PerfProbe() {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)

  useFrame(() => {
    const now = performance.now()
    // renderer.info still holds the previous render here (autoReset).
    const r = gl.info.render
    live.calls = r.calls
    live.tris = r.triangles
    live.stamps.push(now)
    while (live.stamps.length && live.stamps[0] < now - 1000) live.stamps.shift()
    const b = live.bench
    if (b) {
      if (live.last) b.frames.push(now - live.last)
      b.maxCalls = Math.max(b.maxCalls, r.calls)
      b.maxTris = Math.max(b.maxTris, r.triangles)
    }
    live.last = now
  })

  useEffect(() => {
    const panel = document.createElement('div')
    panel.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:9999;padding:8px 10px;font:12px/1.45 monospace;' +
      'color:#e6ffe6;background:rgb(0 0 0 / 0.78);border-radius:8px;white-space:pre;pointer-events:auto'
    const text = document.createElement('div')
    const button = document.createElement('button')
    button.textContent = `Girar ${BENCH_MS / 1000} s`
    button.style.cssText = 'margin-top:6px;font:12px monospace;padding:2px 8px;cursor:pointer;color:#000;background:#cfe'
    const result = document.createElement('div')
    result.style.marginTop = '6px'
    panel.append(text, button, result)
    document.body.append(panel)

    const show = () => {
      const m = gl.info.memory
      const s = useStore.getState()
      const since = performance.now() - 1000
      while (live.stamps.length && live.stamps[0] < since) live.stamps.shift()
      text.textContent =
        `quadros/s  ${live.stamps.length}  (0 com a cena parada)\n` +
        `draw calls ${live.calls}\n` +
        `triângulos ${live.tris.toLocaleString('pt-BR')}\n` +
        `objetos    ${s.order.length}\n` +
        `geometrias ${m.geometries}  texturas ${m.textures}`
    }
    const tick = setInterval(show, 250)

    let raf = 0
    button.onclick = () => {
      if (raf) return
      stopCameraAnim()
      const target = BENCH_TARGET
      const sph = new Spherical(BENCH_RADIUS, BENCH_PHI, 0)
      const startTheta = 0
      const saved = camera.position.clone()
      const savedLook = viewPivot()
      const off = new Vector3()
      live.bench = { start: performance.now(), frames: [], maxCalls: 0, maxTris: 0 }
      live.last = 0
      result.textContent = 'girando...'
      const step = (now: number) => {
        const b = live.bench!
        const k = (now - b.start) / BENCH_MS
        if (k >= 1) {
          raf = 0
          live.bench = null
          camera.position.copy(saved)
          camera.lookAt(savedLook)
          invalidate()
          report(b, now)
          return
        }
        sph.theta = startTheta + k * Math.PI * 2
        camera.position.copy(target).add(off.setFromSpherical(sph))
        camera.lookAt(target)
        invalidate()
        raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }

    const report = (b: Bench, end: number) => {
      const f = [...b.frames].sort((a, z) => a - z)
      const pct = (p: number) => f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0
      const fps = (b.frames.length / (end - b.start)) * 1000
      const row = {
        'FPS médio': +fps.toFixed(1),
        'quadro p95 (ms)': +pct(0.95).toFixed(1),
        'pior quadro (ms)': +(f[f.length - 1] ?? 0).toFixed(1),
        'draw calls (máx)': b.maxCalls,
        'triângulos (máx)': b.maxTris,
        objetos: useStore.getState().order.length,
      }
      result.textContent = Object.entries(row)
        .map(([k, v]) => `${k.padEnd(17)} ${v}`)
        .join('\n')
      console.table(row)
    }

    show()
    return () => {
      clearInterval(tick)
      cancelAnimationFrame(raf)
      live.bench = null
      panel.remove()
    }
  }, [gl, camera, invalidate])

  return null
}

interface Live {
  calls: number
  tris: number
  stamps: number[]
  last: number
  bench: Bench | null
}

// Shared by the frame hook and the panel: a plain module record, never React
// state (the probe mounts once per page).
const live: Live = { calls: 0, tris: 0, stamps: [], last: 0, bench: null }
