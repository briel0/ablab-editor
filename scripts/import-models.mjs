// Copies the models listed in catalog/selection.json from extracted Kenney
// packs into public/models/<category>/<id>.glb.
// Usage: npm run catalog:import -- <dir with extracted packs>
// Packs are untrusted downloads: we only read files, check the GLB magic,
// and refuse models that reference external files.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const packsDir = process.argv[2]
if (!packsDir) {
  console.error('usage: npm run catalog:import -- <packs dir>')
  process.exit(1)
}
const root = resolve(import.meta.dirname, '..')
const sel = JSON.parse(readFileSync(join(root, 'catalog/selection.json'), 'utf8'))
const out = join(root, 'public/models')
rmSync(out, { recursive: true, force: true })

const ID = /^[a-z0-9-]{1,40}$/
let total = 0
const problems = []
for (const m of sel.models) {
  const pack = sel.packs[m.pack]
  if (!ID.test(m.id) || !pack || !sel.categories.some((c) => c.id === m.category)) {
    problems.push(`${m.id}: bad id, pack or category`)
    continue
  }
  const src = join(resolve(packsDir), pack.dir, `${m.file}.glb`)
  if (!existsSync(src)) {
    problems.push(`${m.id}: missing ${src}`)
    continue
  }
  const buf = readFileSync(src)
  if (buf.toString('ascii', 0, 4) !== 'glTF') {
    problems.push(`${m.id}: not a GLB file`)
    continue
  }
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen))
  const external = [...(gltf.images ?? []), ...(gltf.buffers ?? [])].filter((x) => x.uri)
  if (external.length) {
    problems.push(`${m.id}: references external files (${external.map((x) => x.uri).join(', ')})`)
    continue
  }
  mkdirSync(join(out, m.category), { recursive: true })
  writeFileSync(join(out, m.category, `${m.id}.glb`), buf)
  total += buf.length
}
console.log(`copied ${sel.models.length - problems.length} models, ${(total / 1024).toFixed(0)} KB`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
