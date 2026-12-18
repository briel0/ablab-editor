// Builds public/models/<category>/<id>.glb from the models listed in
// catalog/selection.json, taken from extracted Kenney packs.
// Usage: npm run catalog:import -- <dir with extracted packs>
//
// Packs are untrusted downloads: we only read files (never run anything from
// them), check the GLB magic, and refuse buffers outside the GLB or textures
// outside the pack folder.
//
// Every model is processed for weak school PCs (see the budget in CLAUDE.md):
//  - animations, skins and tangents are removed (the editor uses none)
//  - parts that share a material are joined: one draw call per material
//    (Kenney's animated pets and cars come in 5-7 parts with one texture)
//  - the pack texture is embedded and named "<pack>/<image>", so the editor
//    keeps one GPU copy per pack (src/scene/models.ts)
//  - models over the per-model budget make the import fail
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, flatten, join as joinPrims, prune } from '@gltf-transform/functions'

const MAX_KB = 200
const MAX_TRIS = 3000

const packsDir = process.argv[2]
if (!packsDir) {
  console.error('usage: npm run catalog:import -- <packs dir>')
  process.exit(1)
}
const root = resolve(import.meta.dirname, '..')
const sel = JSON.parse(readFileSync(join(root, 'catalog/selection.json'), 'utf8'))
const out = join(root, 'public/models')
rmSync(out, { recursive: true, force: true })

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).setLogger(new Logger(Logger.Verbosity.WARN))
const ID = /^[a-z0-9-]{1,40}$/
/** True when path p is strictly inside folder dir. */
const inside = (dir, p) => {
  const r = relative(dir, p)
  return r !== '' && !r.startsWith('..') && !isAbsolute(r)
}

/** Raw checks on the untrusted file before handing it to the parser. */
function checkRaw(src, packDir) {
  const buf = readFileSync(src)
  if (buf.toString('ascii', 0, 4) !== 'glTF') return 'not a GLB file'
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)))
  if ((gltf.buffers ?? []).some((b) => b.uri)) return 'buffer outside the GLB'
  for (const img of gltf.images ?? []) {
    if (!img.uri) continue
    if (/^[a-z]+:/i.test(img.uri) || !inside(packDir, resolve(dirname(src), decodeURIComponent(img.uri))))
      return `texture outside the pack (${img.uri})`
  }
  return null
}

function stats(doc) {
  let draws = 0
  let tris = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    for (const p of mesh.listPrimitives()) {
      draws++
      tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3
    }
  }
  return { draws, tris: Math.round(tris) }
}

/** Draw calls in the app: flat colors become one mesh (src/scene/mergeParts.ts),
 *  each textured piece still costs its own. */
function appDraws(doc) {
  let textured = 0
  let flat = 0
  for (const node of doc.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      if (p.getMaterial()?.getBaseColorTexture()) textured++
      else flat = 1
    }
  }
  return textured + flat
}

async function processModel(doc, packId) {
  const r = doc.getRoot()
  // Animations: channels and samplers too, or join() still sees the parts as animated.
  for (const a of r.listAnimations()) {
    a.listChannels().forEach((c) => c.dispose())
    a.listSamplers().forEach((s) => s.dispose())
    a.dispose()
  }
  r.listSkins().forEach((s) => s.dispose())
  for (const mesh of r.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      for (const s of p.listSemantics()) if (/^(JOINTS|WEIGHTS)_/.test(s) || s === 'TANGENT') p.setAttribute(s, null)
      // join() only merges parts with the same index type; Kenney mixes 8 and 16 bit.
      const ix = p.getIndices()
      if (ix && ix.getArray() instanceof Uint8Array) ix.setArray(Uint16Array.from(ix.getArray()))
    }
  }
  await doc.transform(dedup(), flatten(), joinPrims({ keepNamed: false }), prune())
  for (const t of r.listTextures()) t.setName(`${packId}/${t.getName() || 'texture'}`).setURI('')
}

let totalKB = 0
const problems = []
const rows = []
for (const m of sel.models) {
  const pack = sel.packs[m.pack]
  if (!ID.test(m.id) || !pack || !sel.categories.some((c) => c.id === m.category)) {
    problems.push(`${m.id}: bad id, pack or category`)
    continue
  }
  const packDir = resolve(packsDir, pack.dir.split('/')[0])
  const src = resolve(packsDir, pack.dir, `${m.file}.glb`)
  if (!inside(resolve(packsDir), src) || !existsSync(src)) {
    problems.push(`${m.id}: missing ${src}`)
    continue
  }
  const bad = checkRaw(src, packDir)
  if (bad) {
    problems.push(`${m.id}: ${bad}`)
    continue
  }
  const doc = await io.read(src)
  const before = stats(doc)
  await processModel(doc, m.pack)
  const after = stats(doc)
  const bin = await io.writeBinary(doc)
  const kb = bin.byteLength / 1024
  if (kb > MAX_KB) problems.push(`${m.id}: ${kb.toFixed(0)} KB > ${MAX_KB} KB`)
  if (after.tris > MAX_TRIS) problems.push(`${m.id}: ${after.tris} triangles > ${MAX_TRIS}`)
  if (appDraws(doc) > 1) problems.push(`${m.id}: ${appDraws(doc)} draw calls (textured pieces can't be merged)`)
  mkdirSync(join(out, m.category), { recursive: true })
  writeFileSync(join(out, m.category, `${m.id}.glb`), bin)
  totalKB += kb
  rows.push({ id: m.id, KB: Math.round(kb), tris: after.tris, draws: `${before.draws} -> ${after.draws}` })
}
console.table(rows)
const draws = rows.reduce((a, r) => a + Number(r.draws.split('-> ')[1]), 0)
console.log(`${rows.length} models, ${totalKB.toFixed(0)} KB, ${(draws / (rows.length || 1)).toFixed(2)} draw calls per model`)
if (problems.length) {
  console.error(`\nOver budget or refused (see CLAUDE.md):\n${problems.join('\n')}`)
  process.exit(1)
}
