import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(__dirname, 'out')
const FRAMES_DIR = path.join(OUT_DIR, 'frames')
const KEYFRAMES_PATH = path.join(OUT_DIR, 'keyframes.json')
const ENDCARD_PNG = path.join(OUT_DIR, 'endcard.png')

// CLI args: node render.mjs [--music path/to/song.mp3] [--out path/to/output.mp4]
const args = process.argv.slice(2)
const getArg = (flag) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : null
}
const musicPath = getArg('--music')
const outMp4 = getArg('--out') || path.join(OUT_DIR, 'ablab3d-promo-en-9x16.mp4')

if (!fs.existsSync(KEYFRAMES_PATH)) {
  console.error('Missing out/keyframes.json — run `npm run record` first.')
  process.exit(1)
}
if (!fs.existsSync(ENDCARD_PNG)) {
  console.error('Missing out/endcard.png — run `npm run record` first.')
  process.exit(1)
}

const meta = JSON.parse(fs.readFileSync(KEYFRAMES_PATH, 'utf8'))
const { fps, sourceWidth, totalFrames, durationSec, panLog } = meta

// Probe actual captured JPEG dimensions (accounts for OS DPI scaling like 125% -> 2400x1350!)
const probeOut = execFileSync(
  'ffprobe',
  [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'csv=p=0:s=x',
    path.join(FRAMES_DIR, 'frame_0000.jpg'),
  ],
  { encoding: 'utf8' }
).trim()
const [actualW, actualH] = probeOut.split('x').map(Number)
const dpiScale = actualW / sourceWidth
const cropH = actualH
const cropW = Math.round((cropH * 9) / 16 / 2) * 2
const maxCropX = actualW - cropW

// Apply gentle Gaussian smoothing pass to panLog so every camera pan is ultra-silky
const smoothedPan = panLog.map((_, i) => {
  let sum = 0
  let wSum = 0
  for (let k = -5; k <= 5; k++) {
    const idx = Math.max(0, Math.min(panLog.length - 1, i + k))
    const w = Math.exp(-(k * k) / 8)
    sum += panLog[idx] * w
    wSum += w
  }
  const px = Math.round((sum / wSum) * dpiScale)
  return Math.max(0, Math.min(maxCropX, px))
})

const cmdLines = []
let lastX = -1
for (let i = 0; i < smoothedPan.length; i++) {
  const x = smoothedPan[i]
  if (x !== lastX) {
    const t = (i / fps).toFixed(4)
    cmdLines.push(`${t} crop@cam x ${x};`)
    lastX = x
  }
}
const sendcmdFile = path.join(OUT_DIR, 'crop_cmds.txt')
fs.writeFileSync(sendcmdFile, cmdLines.join('\n') + '\n', 'utf8')

const escPath = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:')

// Smooth fade-in of the HTML/CSS endcard PNG in the final 4.0s
const cardStart = Math.max(0, durationSec - 4.0).toFixed(2)
const filterComplex = [
  `[0:v]sendcmd=f='${escPath(sendcmdFile)}',crop@cam=w=${cropW}:h=${cropH}:x=${smoothedPan[0]}:y=0,scale=1080:1920:flags=lanczos,setsar=1[base]`,
  `[1:v]scale=1080:1920,format=rgba,fade=t=in:st=${cardStart}:d=0.45:alpha=1[card]`,
  `[base][card]overlay=0:0:shortest=1,format=yuv420p[vout]`,
].join(';')

const ffArgs = [
  '-y',
  '-framerate',
  String(fps),
  '-i',
  path.join(FRAMES_DIR, 'frame_%04d.jpg'),
  '-loop',
  '1',
  '-framerate',
  String(fps),
  '-i',
  ENDCARD_PNG,
]

if (musicPath) {
  if (!fs.existsSync(musicPath)) {
    console.error('Music file not found:', musicPath)
    process.exit(1)
  }
  const fadeOutStart = Math.max(0, durationSec - 1.2).toFixed(2)
  ffArgs.push(
    '-stream_loop',
    '-1',
    '-i',
    musicPath,
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-map',
    '2:a',
    '-af',
    `atrim=0:${durationSec},afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=1.2`,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '17',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-shortest',
    '-movflags',
    '+faststart',
    outMp4
  )
} else {
  ffArgs.push(
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '17',
    '-an',
    '-movflags',
    '+faststart',
    outMp4
  )
}

console.log(`Source ${actualW}x${actualH} (DPI ${dpiScale}x) -> Crop ${cropW}x${cropH} -> 1080x1920`)
console.log(`Rendering ${totalFrames} frames (${durationSec}s) + HTML end-card -> ${outMp4}...`)
execFileSync('ffmpeg', ffArgs, { stdio: 'inherit' })
console.log('RENDER COMPLETE:', outMp4)
