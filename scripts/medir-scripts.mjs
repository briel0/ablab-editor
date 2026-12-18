// Performance of the blocks (CLAUDE.md, budget): opens the stress world
// (300 objects, 100 spinning) in a separate Chrome with the CPU 6x slower and
// measures running vs. stopped. Needs `npm run dev` running.
//   node scripts/medir-scripts.mjs [url]
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const URL_ = process.argv[2] ?? 'http://localhost:5173/?medir&estresse'
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 9333
const profile = mkdtempSync(join(tmpdir(), 'ablab-medir-'))
const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1366,768', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', 'about:blank',
])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  let page
  for (let i = 0; i < 50 && !page; i++) {
    await sleep(300)
    page = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null)
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let seq = 0
  const waiting = new Map()
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    waiting.get(m.id)?.(m)
  }
  const send = (method, params = {}) =>
    new Promise((r) => {
      waiting.set(++seq, r)
      ws.send(JSON.stringify({ id: seq, method, params }))
    })
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description)
    return r.result?.result?.value
  }

  await send('Page.enable')
  await send('Page.navigate', { url: URL_ })
  await sleep(5000) // models load on demand
  await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.RATE ?? 6) })
  await run(`window.__m = {
    spin: () => new Promise((done) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.startsWith('Girar ') && x.textContent.endsWith(' s'))
      b.click()
      setTimeout(() => done(b.nextSibling.textContent), 11500)
    }),
    still: () => new Promise((done) => {
      const f = []; let last = 0; const t0 = performance.now()
      const step = (now) => {
        if (last) f.push(now - last)
        last = now
        if (now - t0 < 4000) return requestAnimationFrame(step)
        f.sort((a, z) => a - z)
        done('parado olhando: rAF p95 ' + f[Math.floor(f.length * 0.95)].toFixed(1) + ' ms, pior ' + f.at(-1).toFixed(1) + ' ms, ' + document.body.innerText.match(/quadros\\/s +\\d+/)?.[0])
      }
      requestAnimationFrame(step)
    }),
  }; 1`)

  const flag = `document.querySelector('.stage-controls .flag').click()`
  const halt = `document.querySelector('.stage-controls .halt').click()`
  for (const view of (process.env.VIEWS ?? 'shaded,edges').split(',')) {
    await run(`window.__ablab.useStore.getState().setViewMode('${view}')`)
    await sleep(2000)
    console.log(`\n=== ${view === 'edges' ? 'Com arestas' : 'Normal'} ===`)
    console.log('-- parado (sem scripts), girando a câmera\n' + (await run('__m.spin()')))
    if (!(await run("!!document.querySelector('.stage-controls')"))) continue
    await run(flag)
    await sleep(2000)
    console.log('-- 100 scripts rodando, câmera parada\n' + (await run('__m.still()')))
    console.log('-- 100 scripts rodando, girando a câmera\n' + (await run('__m.spin()')))
    await run(halt)
  }
  ws.close()
} finally {
  chrome.kill()
  await sleep(1500)
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
