import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(__dirname, 'out')
const FRAMES_DIR = path.join(OUT_DIR, 'frames')
const SUMO_WORLD = path.join(__dirname, 'worlds', 'dois-robos-sumo.json')

const URL = process.env.ABLAB_URL || 'http://localhost:5173/?aa'
const CHROME_PATH =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const VW = 1920
const VH = 1080
const FPS = 30
const BAR = 60 // 2.0s @ 120 BPM

// Horizontal crop window width for exact 9:16 at 1080p height (608x1080 -> 1080x1920)
const CROP_W = 608
const MAX_X = VW - CROP_W // 1312
const clampX = (x) => Math.max(0, Math.min(MAX_X, Math.round(x)))

// Key horizontal camera positions (crop left-edge x):
//   PAN_LEFT  = 0..608    -> Toolbox (0..236) + 372px live 3D viewport (236..608, mid = 422)!
//   PAN_CENTER = 656..1264 -> Full 3D viewport centered!
//   PAN_RIGHT = 1312..1920 -> 352px live 3D viewport (1312..1664, mid = 1488) + full Properties panel (1664..1920)!
const PAN_LEFT = 0
const PAN_DRAW_TOP = 540
const PAN_CENTER = 656
const PAN_RIGHT = MAX_X

const smooth = (t) => {
  const k = Math.max(0, Math.min(1, t))
  return k * k * (3 - 2 * k)
}
const lerp = (a, b, t) => a + (b - a) * t

async function main() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true })
  fs.mkdirSync(FRAMES_DIR, { recursive: true })

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: false,
    args: [
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      `--window-size=${VW},${VH}`,
      '--window-position=-2400,0',
    ],
  })

  const context = await browser.newContext({
    viewport: { width: VW, height: VH },
    locale: 'en-US',
    deviceScaleFactor: 1,
  })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)

  await page.addInitScript(() => {
    localStorage.setItem('ablab3d:lang', 'en')
    localStorage.setItem('ablab3d:view', JSON.stringify({ viewMode: 'edges', gridOn: true, gridStep: 1 }))
    localStorage.setItem('ablab3d:viewbar-open', '1')
  })

  console.log('Opening', URL)
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => Boolean(window.__ablab?.sceneApi?.camera && window.__ablab?.useStore), {
    timeout: 15000,
  })

  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = `
      .toast, .save-notice { display: none !important; }
      #promo-cursor {
        position: fixed; left: 0; top: 0; width: 34px; height: 34px;
        pointer-events: none; z-index: 999999;
        transform: translate(-100px, -100px);
        filter: drop-shadow(0 3px 6px rgba(15, 23, 42, 0.35));
      }
      #promo-ripple {
        position: fixed; left: 0; top: 0; width: 44px; height: 44px;
        margin-left: -22px; margin-top: -22px; border-radius: 999px;
        border: 3px solid #3da5ff; background: rgba(61, 165, 255, 0.22);
        pointer-events: none; z-index: 999998; opacity: 0; transform: translate(-100px, -100px) scale(0.4);
      }
    `
    document.head.appendChild(style)
    const cur = document.createElement('div')
    cur.id = 'promo-cursor'
    cur.innerHTML = `<svg viewBox="0 0 28 28" width="34" height="34" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 3L23 13.2L14.3 15.4L10.6 23.8L4 3Z" fill="#ffffff" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>
    </svg>`
    document.body.appendChild(cur)
    const rip = document.createElement('div')
    rip.id = 'promo-ripple'
    document.body.appendChild(rip)
  })

  let frameIdx = 0
  let curX = 960
  let curY = 540
  let camPanX = PAN_CENTER
  const panLog = []

  async function setCursor(x, y, visible = true) {
    curX = x
    curY = y
    await page.evaluate(
      ({ x, y, visible }) => {
        const el = document.getElementById('promo-cursor')
        if (el) {
          el.style.opacity = visible ? '1' : '0'
          el.style.transform = `translate(${x - 4}px, ${y - 3}px)`
        }
      },
      { x, y, visible }
    )
  }

  async function setRipple(x, y, progress) {
    await page.evaluate(
      ({ x, y, progress }) => {
        const el = document.getElementById('promo-ripple')
        if (!el) return
        if (progress <= 0 || progress >= 1) {
          el.style.opacity = '0'
        } else {
          el.style.opacity = String(1 - progress)
          el.style.transform = `translate(${x}px, ${y}px) scale(${0.4 + progress * 1.15})`
        }
      },
      { x, y, progress }
    )
  }

  // Orbit camera with optional screen-space horizontal framing (`screenTargetX` places `worldTarget`
  // at an exact X pixel on screen — e.g. 422 beside Toolbox or 1488 beside Properties!).
  async function setOrbitCamera(radius, theta, phi, worldTarget = [0, 1.2, 0], screenTargetX = null) {
    await page.evaluate(
      ({ radius, theta, phi, worldTarget, screenTargetX }) => {
        const { sceneApi } = window.__ablab
        const cam = sceneApi.camera
        const rect = sceneApi.canvas.getBoundingClientRect()
        const setWithShift = (shiftRight) => {
          const sx = Math.sin(phi) * Math.sin(theta)
          const sy = Math.cos(phi)
          const sz = Math.sin(phi) * Math.cos(theta)
          // Camera right vector = normalize(up x dir_to_cam) = (cos(theta), 0, -sin(theta))
          const rx = Math.cos(theta)
          const rz = -Math.sin(theta)
          const tx = worldTarget[0] + rx * shiftRight
          const ty = worldTarget[1]
          const tz = worldTarget[2] + rz * shiftRight
          cam.position.set(tx + radius * sx, ty + radius * sy, tz + radius * sz)
          cam.lookAt(tx, ty, tz)
          cam.updateMatrixWorld()
          cam.updateProjectionMatrix()
        }
        if (screenTargetX === null) {
          setWithShift(0)
        } else {
          // Binary search exact lateral shift so worldTarget lands on screenTargetX (within <0.5px)
          let lo = -40
          let hi = 40
          for (let it = 0; it < 18; it++) {
            const mid = (lo + hi) / 2
            setWithShift(mid)
            const v = cam.position.clone().set(worldTarget[0], worldTarget[1], worldTarget[2]).project(cam)
            const px = rect.left + ((v.x + 1) / 2) * rect.width
            // Larger shiftRight moves camera right -> object moves LEFT (smaller px)
            if (px > screenTargetX) lo = mid
            else hi = mid
          }
          setWithShift((lo + hi) / 2)
        }
        sceneApi.invalidate()
      },
      { radius, theta, phi, worldTarget, screenTargetX }
    )
  }

  async function projectWorldToScreen(wx, wy, wz) {
    return page.evaluate(
      ({ wx, wy, wz }) => {
        const { sceneApi } = window.__ablab
        const cam = sceneApi.camera
        const rect = sceneApi.canvas.getBoundingClientRect()
        cam.updateMatrixWorld()
        cam.updateProjectionMatrix()
        const v = cam.position.clone().set(wx, wy, wz).project(cam)
        return {
          x: rect.left + ((v.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - v.y) / 2) * rect.height,
        }
      },
      { wx, wy, wz }
    )
  }

  async function getElementCenter(locator) {
    const box = await locator.boundingBox()
    if (!box) throw new Error('Element not visible for boundingBox')
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  async function snapFrame() {
    await page.evaluate(
      () =>
        new Promise((res) => {
          window.__ablab.sceneApi.invalidate()
          requestAnimationFrame(() => requestAnimationFrame(res))
        })
    )
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94 })
    const file = path.join(FRAMES_DIR, `frame_${String(frameIdx).padStart(4, '0')}.jpg`)
    fs.writeFileSync(file, Buffer.from(data, 'base64'))
    panLog.push(clampX(camPanX))
    frameIdx++
  }

  async function runFrames(count, fn) {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 1 : i / (count - 1)
      if (fn) await fn(t, i)
      await snapFrame()
    }
  }

  async function glideCursor(tx, ty, frames, targetPanX = camPanX, moveMouse = true) {
    const sx = curX
    const sy = curY
    const sp = camPanX
    await runFrames(frames, async (t) => {
      const e = smooth(t)
      const x = lerp(sx, tx, e)
      const y = lerp(sy, ty, e)
      camPanX = lerp(sp, targetPanX, e)
      await setCursor(x, y, true)
      if (moveMouse) await page.mouse.move(x, y)
    })
  }

  async function clickAt(x, y, frames = 7, realClick = true) {
    await setCursor(x, y, true)
    if (realClick) await page.mouse.click(x, y)
    await runFrames(frames, async (t) => {
      await setRipple(x, y, t)
    })
    await setRipple(x, y, 1)
  }

  async function clickLocator(locator, moveFrames = 10, targetPanX = camPanX) {
    const { x, y } = await getElementCenter(locator)
    await glideCursor(x, y, moveFrames, targetPanX, true)
    await clickAt(x, y, 6, true)
    return { x, y }
  }

  async function uploadWorld(filePath) {
    const input = page.locator('input[type="file"][accept*=".json"]')
    await input.setInputFiles(filePath)
    await page.waitForTimeout(350)
  }

  async function clearWorld() {
    await page.evaluate(() => {
      const s = window.__ablab.useStore.getState()
      s.loadWorld({ objects: {}, order: [] })
      s.setTool('select')
      s.select(null)
    })
    await page.waitForTimeout(100)
  }

  // Wait until the newest model GLB finishes loading into Three.js (no longer placeholder box)
  async function waitModelLoaded(id) {
    await page.waitForFunction(
      (objId) => {
        const g = window.__ablab.sceneApi.scene
        let meshes = 0
        g.traverse((o) => {
          if (o.isMesh) meshes++
        })
        return Boolean(objId) && meshes > 1
      },
      id,
      { timeout: 5000 }
    )
    await page.waitForTimeout(180)
  }

  // ==========================================================================
  // ACT 0 — HOOK (0.0s -> 2.0s = 60 frames = 1 bar @ 120 BPM)
  // Instant flash of both Sumo Robots spinning cleanly in "With edges" mode!
  // ==========================================================================
  console.log('Recording ACT 0: Hook (2.0s)...')
  await uploadWorld(SUMO_WORLD)
  await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    s.setViewMode('edges')
    s.select(null)
  })
  await setCursor(-100, -100, false)
  camPanX = PAN_CENTER
  await runFrames(BAR, async (t) => {
    const e = smooth(t)
    await setOrbitCamera(lerp(18.5, 16.5, e), lerp(0.55, 1.25, e), lerp(1.02, 0.94, e), [0.3, 1.4, 0.2])
  })

  // ==========================================================================
  // ACT 1 — CATALOG WORLD BUILDING (2.0s -> 10.0s = 240 frames = 4 bars)
  // Split-screen magic: crop stays FIXED on PAN_LEFT (0..608) showing Toolbox
  // (0..236) AND live 3D scene (236..608) SIDE BY SIDE! LookAt puts world (0,0,0)
  // at screenX = 430 so EVERY clicked model visibly pops onto the grass LIVE!
  // ==========================================================================
  console.log('Recording ACT 1: Split-View Catalog World Building (8.0s)...')
  await clearWorld()
  await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    s.setViewMode('shaded')
    s.setGrid(true, 1)
  })
  camPanX = PAN_LEFT
  await setOrbitCamera(26.5, 0.48, 1.0, [0, 1.8, 0.2], 435)
  await setCursor(120, 210, true)

  async function placeCatalogItem(tabName, itemName, pos, rot = [0, 0, 0], holdFrames = 14) {
    if (tabName) {
      await clickLocator(page.getByRole('tab', { name: tabName }), 9, PAN_LEFT)
    }
    await clickLocator(page.getByRole('button', { name: itemName, exact: true }), 9, PAN_LEFT)
    const id = await page.evaluate(() => {
      const s = window.__ablab.useStore.getState()
      return s.order[s.order.length - 1]
    })
    await waitModelLoaded(id)
    await page.evaluate(
      ({ id, pos, rot }) => {
        const s = window.__ablab.useStore.getState()
        if (id) s.update(id, { position: pos, rotation: rot })
        s.select(null)
      },
      { id, pos, rot }
    )
    // Hold frames so viewer sees the newly placed 3D object right next to the toolbox!
    await runFrames(holdFrames)
  }

  // 5 models popping in live right beside the Toolbox!
  // House 2 size is [12.29, 8.66, 7.2] -> x in [-6.15, +6.15], z in [-6.8, +0.4]
  await placeCatalogItem('Buildings', 'House 2', [0, 4.33, -3.2], [0, 0, 0], 16)
  await placeCatalogItem('Nature', 'Tree', [-8.4, 3.41, -1.8], [0, 0, 0], 12)
  await placeCatalogItem(null, 'Pine', [7.8, 3.06, -2.2], [0, 0, 0], 12)
  await placeCatalogItem('Vehicles', 'Sports car', [2.6, 0.85, 4.0], [0, -0.45, 0], 12)
  await placeCatalogItem('Animals', 'Dog', [-2.2, 0.4, 3.8], [0, 0.55, 0], 12)

  // Now show LIVE SCALING on the Dog right in front of the house (real green +Y handle + Shift keep proportions!)
  const dogId = await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    return s.order[s.order.length - 1]
  })
  // Click Scale button in the top bar (visible right inside PAN_LEFT!)
  await clickLocator(page.getByRole('button', { name: 'Scale' }), 10, PAN_LEFT)
  await page.evaluate((id) => window.__ablab.useStore.getState().select(id), dogId)
  // Smoothly frame the world centered so the Dog + glowing scale balls are big and clear!
  await runFrames(16, async (t) => {
    const e = smooth(t)
    camPanX = lerp(PAN_LEFT, PAN_CENTER, e)
    const targetScreenX = lerp(435, 950, e)
    await setOrbitCamera(lerp(26.5, 19.0, e), lerp(0.48, 0.28, e), lerp(1.0, 0.96, e), [-0.5, 1.8, 0.8], targetScreenX)
  })
  // Compute exact screen position of the Dog's top +Y green scale ball!
  const ballPos = await page.evaluate(() => {
    const { sceneApi } = window.__ablab
    const cam = sceneApi.camera
    const rect = sceneApi.canvas.getBoundingClientRect()
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
    // Dog sits at [-2.2, 0.4, 3.8], height 0.79 -> top at y=0.795
    const center = cam.position.clone().set(-2.2, 0.4, 3.8)
    const dist = cam.position.distanceTo(center)
    const worldPerPx = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / rect.height
    const ballWorld = center.clone().set(-2.2, 0.795 + 18 * worldPerPx, 3.8)
    ballWorld.project(cam)
    return {
      x: rect.left + ((ballWorld.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - ballWorld.y) / 2) * rect.height,
    }
  })
  await glideCursor(ballPos.x, ballPos.y, 12, PAN_CENTER, true)
  await runFrames(5) // pause briefly so yellow hover glow shows!
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await glideCursor(ballPos.x, ballPos.y - 115, 26, PAN_CENTER, true)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await runFrames(10)
  await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    s.setTool('select')
    s.select(null)
  })

  // Joyful orbit around the cozy mini-world (with giant puppy & trees cleanly outside House 2!)
  await setCursor(-100, -100, false)
  await runFrames(42, async (t) => {
    const e = smooth(t)
    camPanX = PAN_CENTER
    await setOrbitCamera(lerp(19.0, 20.5, e), lerp(0.28, -0.45, e), lerp(0.96, 0.92, e), [-0.3, 2.0, 0.0])
  })

  // ==========================================================================
  // ACT 2 — COMPLEX FUSION SKETCH: 7-OP ABLAB ROBOT HEAD! (10.0s -> 25.0s)
  // 4 JOIN shapes (head + left ear + right ear + top antenna dome)
  // + 3 HOLE shapes (left eye + right eye + visor mouth)
  // + live 3D Extrusion ("HEIGHT Y 2.20")
  // + Split-view RIGHT (3D Robot Head at x=1488 + FULL Properties menu 1664..1920):
  //   live Corners rounding + live Color menu clicks!
  // ==========================================================================
  console.log('Recording ACT 2: Complex 7-Op Robot Head Sketch + Properties (15.0s)...')
  await clearWorld()
  await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    s.setViewMode('shaded')
    s.setGrid(true, 1)
  })
  await setOrbitCamera(17, 0.78, 0.95, [0, 0, 0])
  camPanX = PAN_DRAW_TOP
  await setCursor(680, 110, true)

  // Open Draw tool -> smoothly animates into top-down view
  await clickLocator(page.getByRole('button', { name: 'Draw' }), 10, PAN_DRAW_TOP)
  await runFrames(16, async (t) => {
    camPanX = lerp(PAN_DRAW_TOP, PAN_CENTER, smooth(t))
  })
  // Ensure clean top-down framing wide enough for the 10-unit wide Robot Head (-5..+5)
  await setOrbitCamera(19, 0, 0.05, [0, 0, 0])

  async function drawRect(x1, z1, x2, z2, moveA = 8, dragF = 12) {
    const p1 = await projectWorldToScreen(x1, 0, z1)
    const p2 = await projectWorldToScreen(x2, 0, z2)
    await glideCursor(p1.x, p1.y, moveA, PAN_CENTER, true)
    await clickAt(p1.x, p1.y, 4, true)
    await glideCursor(p2.x, p2.y, dragF, PAN_CENTER, true)
    await clickAt(p2.x, p2.y, 5, true)
  }

  async function drawCircle(cx, cz, rx, rz, moveA = 8, dragF = 11) {
    const p0 = await projectWorldToScreen(cx, 0, cz)
    const p1 = await projectWorldToScreen(rx, 0, rz)
    await glideCursor(p0.x, p0.y, moveA, PAN_CENTER, true)
    await clickAt(p0.x, p0.y, 4, true)
    await glideCursor(p1.x, p1.y, dragF, PAN_CENTER, true)
    await clickAt(p1.x, p1.y, 5, true)
  }

  // --- JOIN PHASE (4 shapes fusing into the AbLab Robot Head silhouette!) ---
  await clickLocator(page.getByRole('radio', { name: 'Rectangle' }), 8, PAN_CENTER)
  await drawRect(-4, -3, 4, 3, 8, 14)      // 1. Main head (8x6)
  await drawRect(-5, -1, -3, 1, 7, 10)     // 2. Left ear (fuses!)
  await drawRect(3, -1, 5, 1, 7, 10)       // 3. Right ear (fuses!)
  await clickLocator(page.getByRole('radio', { name: 'Circle' }), 8, PAN_CENTER)
  await drawCircle(0, -3, 1.2, -3, 7, 10)  // 4. Top antenna dome (fuses!)

  // --- HOLE PHASE (3 cutouts: left eye, right eye, robot mouth!) ---
  await clickLocator(page.getByRole('radio', { name: 'Hole' }), 8, PAN_CENTER)
  await drawCircle(-2, -1, -1, -1, 7, 10)  // 5. Left eye hole
  await drawCircle(2, -1, 3, -1, 7, 10)    // 6. Right eye hole
  await clickLocator(page.getByRole('radio', { name: 'Rectangle' }), 8, PAN_CENTER)
  await drawRect(-2, 1, 2, 2, 7, 11)       // 7. Visor mouth hole

  // Brief 0.4s beat to admire the complete 7-op perforated 2D profile before extruding!
  await runFrames(12)

  // --- GIVE HEIGHT PHASE (live 3D extrusion!) ---
  await clickLocator(page.getByRole('button', { name: /Give height/ }), 10, PAN_CENTER)
  await runFrames(16) // let camera tilt cleanly to 3/4 view

  const exStart = await projectWorldToScreen(0, 0.25, 0)
  const exEnd = await projectWorldToScreen(0, 2.3, 0)
  await glideCursor(exStart.x, exStart.y, 7, PAN_CENTER, true)
  await glideCursor(exEnd.x, exEnd.y, 32, PAN_CENTER, true) // slow dramatic extrusion!
  await clickAt(exEnd.x, exEnd.y, 8, true)
  await runFrames(12) // hold extruded piece for a beat!

  // --- PROPERTIES SPLIT-VIEW (PAN_RIGHT = 1312..1920):
  //     Left half (1312..1664, mid 1488) = 3D Robot Head!
  //     Right half (1664..1920) = 100% of Properties (Corners + full Color menu)! ---
  await runFrames(18, async (t) => {
    const e = smooth(t)
    camPanX = lerp(PAN_CENTER, PAN_RIGHT, e)
    const screenX = lerp(950, 1485, e)
    await setOrbitCamera(lerp(18, 22, e), lerp(0.55, 0.22, e), lerp(0.85, 0.72, e), [0, 1.1, 0], screenX)
  })
  // Lock split-view rock-solid while clicking Corners & Colors (Claude's rule: never move camera during clicks!)
  camPanX = PAN_RIGHT
  await setOrbitCamera(22, 0.22, 0.72, [0, 1.1, 0], 1485)

  // Corners: A little -> Medium (watch the robot head, ears & mouth fillet LIVE!)
  await clickLocator(page.getByRole('radio', { name: 'A little' }), 10, PAN_RIGHT)
  await runFrames(12)
  await clickLocator(page.getByRole('radio', { name: 'Medium' }), 10, PAN_RIGHT)
  await runFrames(16)

  // Color Menu: cycle 5 vibrant colors live right next to the 3D robot head!
  const swatches = ['#c4281c', '#f5cd30', '#4b974b', '#da8541', '#0d69ac']
  for (let i = 0; i < swatches.length; i++) {
    const sw = page.locator(`button.swatch[title="${swatches[i]}"]`)
    await clickLocator(sw, 7, PAN_RIGHT)
    await runFrames(i === swatches.length - 1 ? 22 : 9) // hold final AbLab Blue longer!
  }

  // Smooth pan back to CENTER + toggle With edges + admire the finished blue Robot Head!
  await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    s.setViewMode('edges')
    s.select(null)
  })
  await setCursor(-100, -100, false)
  await runFrames(48, async (t) => {
    const e = smooth(t)
    camPanX = lerp(PAN_RIGHT, PAN_CENTER, smooth(Math.min(1, t * 2.2)))
    const screenX = lerp(1485, 950, smooth(Math.min(1, t * 2.2)))
    await setOrbitCamera(lerp(22, 13.5, e), lerp(0.22, -0.55, e), lerp(0.72, 0.68, e), [0, 1.0, 0], screenX)
  })

  // ==========================================================================
  // ACT 3 — GRAND FINALE: SUMO ROBOTS + NORMAL <-> WITH EDGES + "link in bio"
  // ==========================================================================
  console.log('Recording ACT 3: Grand Finale Sumo Robots...')
  await uploadWorld(SUMO_WORLD)
  await page.evaluate(() => {
    const s = window.__ablab.useStore.getState()
    s.setViewMode('shaded')
    s.setGrid(true, 0.5)
    s.select(null)
  })
  camPanX = PAN_CENTER
  await setCursor(-100, -100, false)

  // 3.5s sweep in Normal (shaded) view
  await runFrames(105, async (t) => {
    const e = smooth(t)
    await setOrbitCamera(lerp(20.0, 15.2, e), lerp(-0.55, 0.45, e), lerp(1.06, 0.92, e), [0.3, 1.4, 0.3])
  })

  // Beat snap -> With edges!
  await page.evaluate(() => {
    window.__ablab.useStore.getState().setViewMode('edges')
  })

  // 5.5s hero orbit + pullback for "AbLab3D · link in bio"
  await runFrames(165, async (t) => {
    const e = smooth(t)
    await setOrbitCamera(lerp(15.2, 19.0, e), lerp(0.45, 1.35, e), lerp(0.92, 0.98, e), [0.2, 1.4, 0.2])
  })

  // Render crisp 1080x1920 transparent PNG end-card from endcard.html (designed with Codex!)
  console.log('Rendering transparent 1080x1920 end-card PNG...')
  const cardCtx = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
  })
  const cardPage = await cardCtx.newPage()
  await cardPage.goto('file:///' + path.join(__dirname, 'endcard.html').replace(/\\/g, '/'), {
    waitUntil: 'networkidle',
  })
  await cardPage.evaluate(() => document.fonts.ready)
  await cardPage.screenshot({
    path: path.join(OUT_DIR, 'endcard.png'),
    omitBackground: true,
  })
  await cardCtx.close()

  await browser.close()

  const meta = {
    fps: FPS,
    sourceWidth: VW,
    sourceHeight: VH,
    cropWidth: CROP_W,
    cropHeight: VH,
    totalFrames: frameIdx,
    durationSec: +(frameIdx / FPS).toFixed(3),
    panLog,
  }
  fs.writeFileSync(path.join(OUT_DIR, 'keyframes.json'), JSON.stringify(meta))
  console.log(`DONE! Captured ${frameIdx} frames (${meta.durationSec}s) -> ${FRAMES_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
