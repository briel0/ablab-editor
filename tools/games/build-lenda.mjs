// Gera tools/games/a-lenda-do-cristal.json: um jogo completo feito só com os
// blocos do AbLab (abrir com 📂 e apertar ▶). É a prova dos operadores e das
// variáveis, e o caso mais pesado que temos de blocos.
//
//   node tools/games/build-lenda.mjs
//   node tools/games/build-lenda.mjs ver <pasta>  (um mundo parado por cena,
//     só com as câmeras: ▶ e a tecla 1-5, para conferir o posicionamento)
//
// Posições: no AbLab a posição é o CENTRO do objeto. Aqui tudo é descrito por
// (x, z) e apoiado pela base no piso, com o tamanho real de cada modelo
// (sizes.mjs). No fim o script confere as sobreposições e falha se houver.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SIZES } from './sizes.mjs'

const D2R = Math.PI / 180
const r = (n) => Math.round(n * 1000) / 1000

// ---- blocos ----
let seq = 0
const b = (op, args, extra) => ({ id: `b${++seq}`, op, ...(args ? { args } : {}), ...extra })
/** Separa valores digitados de blocos encaixados. */
function fill(op, values, extra) {
  const args = {}
  const inputs = {}
  for (const [k, v] of Object.entries(values)) {
    if (v && typeof v === 'object') inputs[k] = v
    else args[k] = v
  }
  return b(op, args, { ...(Object.keys(inputs).length ? { inputs } : {}), ...extra })
}
const flag = () => b('flag')
const onKey = (key) => b('key', { key })
const clicked = () => b('clicked')
const on = (msg) => b('receive', { msg })
const send = (msg) => b('broadcast', { msg })
const sendWait = (msg) => b('broadcastWait', { msg })
const wait = (secs) => fill('wait', { secs })
const repeat = (times, ...body) => fill('repeat', { times }, { body })
const forever = (...body) => b('forever', undefined, { body })
const when = (cond, ...body) => b('if', undefined, { cond, body })
const whenElse = (cond, body, other) => b('ifElse', undefined, { cond, body, else: other })
const until = (cond) => b('waitUntil', undefined, { cond })
const key = (k) => b('keyPressed', { key: k })
const stopOthers = () => b('stop', { what: 'others' })
const stopThis = () => b('stop', { what: 'this' })
const stopAll = () => b('stop', { what: 'all' })
const move = (steps) => fill('move', { steps })
const rise = (steps) => fill('rise', { steps })
const turn = (deg) => fill('turnRight', { deg })
const goTo = ([x, y, z]) => fill('goTo', { x: r(x), y: r(y), z: r(z) })
const glide = (secs, [x, y, z]) => fill('glide', { secs, x: r(x), y: r(y), z: r(z) })
const say = (text) => fill('say', { text })
const sayFor = (text, secs) => fill('sayFor', { text, secs })
const color = (c) => b('setColor', { color: c })
const size = (pct) => fill('setSize', { pct })
const grow = (by) => fill('changeSize', { by })
const show = () => b('show')
const hide = () => b('hide')

// ---- operadores ----
const add = (x, y) => fill('add', { a: x, b: y })
const sub = (x, y) => fill('sub', { a: x, b: y })
const mul = (x, y) => fill('mul', { a: x, b: y })
const div = (x, y) => fill('div', { a: x, b: y })
const random = (from, to) => fill('random', { from, to })
const eq = (x, y) => fill('eq', { a: x, b: y })
const lt = (x, y) => fill('lt', { a: x, b: y })
const gt = (x, y) => fill('gt', { a: x, b: y })
const and = (x, y) => fill('and', { a: x, b: y })
const or = (x, y) => fill('or', { a: x, b: y })
const join = (...parts) => parts.reduceRight((rest, part) => fill('join', { a: part, b: rest }))

// ---- variáveis ----
const variables = []
function variable(name, visible = false) {
  const id = `v-${name.replace(/[^a-z]/gi, '')}`
  variables.push({ id, name, value: 0, visible })
  return {
    get: () => b('variable', { var: id }),
    set: (value) => fill('setVar', { var: id, value }),
    change: (by) => fill('changeVar', { var: id, by }),
    show: () => b('showVar', { var: id }),
    hide: () => b('hideVar', { var: id }),
  }
}
const pontos = variable('pontos', true)
const vidas = variable('vidas', true)
const tempo = variable('tempo')
const recorde = variable('recorde', true)
const cristais = variable('cristais')
const bichos = variable('bichos')
const dragao = variable('dragão')
const resposta = variable('resposta')
const certo = variable('certo')
const acertou = variable('acertou')
const ataque = variable('ataque')
const na = variable('a')
const nb = variable('b')

// ---- geometria ----
/** Floors: what an object stands on is the highest one under its center. */
const floors = []
const floorTop = (x, z) =>
  floors.reduce((top, f) => {
    const inside = f.round ? Math.hypot(x - f.x, z - f.z) <= f.w / 2 : Math.abs(x - f.x) <= f.w / 2 && Math.abs(z - f.z) <= f.d / 2
    return inside ? Math.max(top, f.top) : top
  }, 0)

/** Width, height and depth of the box around a shape turned by `yaw` degrees. */
function footprint([w, h, d], yaw) {
  const c = Math.abs(Math.cos(yaw * D2R))
  const s = Math.abs(Math.sin(yaw * D2R))
  return [c * w + s * d, h, s * w + c * d]
}
const boxAt = ([x, y, z], [w, h, d]) => ({ min: [x - w / 2, y - h / 2, z - d / 2], max: [x + w / 2, y + h / 2, z + d / 2] })
// Touching is fine; entering each other by more than 5 cm is not.
const hits = (p, q) => [0, 1, 2].every((k) => Math.min(p.max[k], q.max[k]) - Math.max(p.min[k], q.min[k]) > 0.05)
/** Whether the segment from a to z goes through the box. */
function crosses(a, z, box) {
  let t0 = 0
  let t1 = 1
  for (let k = 0; k < 3; k++) {
    const d = z[k] - a[k] || 1e-9
    const u = (box.min[k] - a[k]) / d
    const v = (box.max[k] - a[k]) / d
    t0 = Math.max(t0, Math.min(u, v))
    t1 = Math.min(t1, Math.max(u, v))
  }
  return t0 < t1
}

// ---- objetos ----
const objects = []
/** What takes room: { box, name, group, stage }. Same group may overlap; different stages never coexist. */
const solids = []
let n = 0

function claim(name, box, { group, stage } = {}) {
  solids.push({ box, name, group, stage })
}

function create(spec, center, { scale, yaw = 0, name, color: c = '#a3a2a5' }) {
  const o = {
    id: `o${++n}`,
    ...spec,
    name,
    color: c,
    position: center.map(r),
    rotation: [0, r(yaw * D2R), 0],
    scale: scale.map(r),
    anchored: true,
    scripts: [],
  }
  objects.push(o)
  o.run = (...blocks) => {
    const i = o.scripts.length
    o.scripts.push({ id: `${o.id}s${i}`, x: 24 + (i % 3) * 420, y: 40 + Math.floor(i / 3) * 520, blocks })
    return o
  }
  return o
}

/**
 * A catalog model at (x, z), standing on the floor (or `lift` above it).
 * `solid: false` for things that are not there while playing (moved away).
 */
function model(modelId, [x, z], { s = 1, yaw = 0, lift = 0, name = modelId, group, stage, solid = true } = {}) {
  if (!SIZES[modelId]) throw new Error('unknown model ' + modelId)
  const dim = SIZES[modelId].map((v) => v * s)
  const box = footprint(dim, yaw)
  const center = [x, floorTop(x, z) + lift + dim[1] / 2, z]
  const o = create({ kind: 'model', modelId }, center, { scale: [s, s, s], yaw, name })
  if (solid) claim(name, boxAt(center, box), { group, stage })
  return o
}

/** A Forma. `base` is the height of its bottom (default: on the floor). */
function part(shape, c, [x, z], scale, { base, yaw = 0, name = shape, group, stage, solid = true } = {}) {
  const center = [x, (base ?? floorTop(x, z)) + scale[1] / 2, z]
  const o = create({ kind: 'part', shape }, center, { scale, yaw, name, color: c })
  if (solid) claim(name, boxAt(center, footprint(scale, yaw)), { group, stage })
  return o
}

/** A floor: flat, and others stand on it. */
function floor(shape, c, [x, z], w, d, h, name) {
  floors.push({ x, z, w, d, top: h, round: shape === 'cylinder' })
  return part(shape, c, [x, z], [w, h, d], { base: 0, name, solid: false })
}

const AWAY = [900, -50, 900]
const vanish = () => [hide(), goTo(AWAY)]
/** Where it was built. */
const home = (o) => o.position
/** Appears only when called. */
const startsHidden = (o) => o.run(flag(), ...vanish())

// Zonas do mapa (centro x, z).
const HUB = [0, 0]
const FOREST = [-36, -34]
const FARM = [38, -32]
const TEMPLE = [-36, 34]
const LAIR = [36, 34]
const at = ([cx, cz], x, z) => [cx + x, cz + z]

// Sorteio fixo (o arquivo sai igual toda vez).
let seed = 7
const rnd = (a, z) => a + (z - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647)

/** Tries random places until the model fits there and hides nothing in `keep` from the camera. */
function scatter(id, zone, count, { ring, scale = [1, 1], keep = [], eye }) {
  let placed = 0
  for (let tries = 0; placed < count && tries < 4000; tries++) {
    const a = rnd(0, Math.PI * 2)
    const d = rnd(...ring)
    const [x, z] = at(zone, Math.cos(a) * d, Math.sin(a) * d)
    const s = r(rnd(...scale))
    const yaw = r(rnd(0, 360))
    const dim = SIZES[id].map((v) => v * s)
    const box = boxAt([x, floorTop(x, z) + dim[1] / 2, z], footprint(dim, yaw))
    if (solids.some((o) => hits(o.box, box))) continue
    if (keep.some((p) => crosses(eye, p, box))) continue
    model(id, [x, z], { s, yaw })
    placed++
  }
  if (placed < count) console.warn(`só couberam ${placed} de ${count} ${id}`)
}

// ===== Câmeras =====
// "câmera segue" + "câmera solta" no mesmo passo = corte. Um bloco fino virado
// 180° deixa a câmera do lado +Z, a 3× a altura dele de distância.
const cameraDistance = (height) => Math.max(8, height * 3)
const eyeOf = (zone, height) => [zone[0], 1 + cameraDistance(height) * 0.45, zone[1] + cameraDistance(height)]
function camera(zone, height, msg, numberKey, label) {
  const cam = part('block', '#ffffff', AWAY.filter((_, i) => i !== 1), [0.1, height, 0.1], { yaw: 180, name: `Câmera ${label}`, solid: false })
  const cut = () => [goTo([zone[0], 1, zone[1]]), b('camFollow', { target: 'self' }), b('camFree'), goTo(AWAY)]
  cam.run(flag(), hide())
  cam.run(on(msg), ...cut())
  cam.run(onKey(numberKey), ...cut())
}
camera(HUB, 8, 'ver-praca', '1', 'Praça')
camera(FOREST, 10, 'ver-floresta', '2', 'Floresta')
camera(FARM, 10, 'ver-fazenda', '3', 'Fazenda')
camera(TEMPLE, 8, 'ver-templo', '4', 'Templo')
camera(LAIR, 9.5, 'ver-covil', '5', 'Covil')

// ===== Praça =====
floor('cylinder', '#d9c8a0', HUB, 24, 24, 0.2, 'Praça')
model('casa-4', at(HUB, -18, -9), { yaw: 30, name: 'Casa' })
model('casa-2', at(HUB, 19, -9), { yaw: -30, name: 'Casarão' })
const PEDESTAL = at(HUB, 0, -4)
part('cylinder', '#7d889c', PEDESTAL, [3.4, 1.6, 3.4], { name: 'Pedestal' })
const crystal = part('block', '#00d4ff', PEDESTAL, [2, 3.4, 2], { base: 2.4, yaw: 45, name: 'Cristal do Reino' })
model('fogueira', at(HUB, 7.5, -1), { s: 1.2 })
for (const [x, z] of [[-9, 6], [9.5, 6], [-7.5, -8], [7.5, -8]]) model('carvalho', at(HUB, x, z))
for (const [x, id, name] of [[-7.5, 'pessoa-1', 'Ana'], [-3.8, 'pessoa-3', 'Beto']]) {
  model(id, at(HUB, x, 1), { s: 1.2, name }).run(
    on('festa'),
    forever(rise(0.5), wait(0.15), rise(-0.5), turn(45), wait(0.15)),
  )
}
crystal.run(flag(), forever(turn(3)))
crystal.run(on('roubo'), say('Socorro!'), repeat(30, rise(0.9), turn(30)), say(''), ...vanish())
crystal.run(on('festa'), goTo(home(crystal)), show(), forever(turn(8), color('#f5cd30'), wait(0.2), color('#00d4ff'), wait(0.2)))

// ===== Herói =====
const HERO_S = 1.3
const HERO_Y = (SIZES.cavaleiro[1] * HERO_S) / 2
const hero = model('cavaleiro', at(HUB, 0, 5), { s: HERO_S, name: 'Herói' })
const heroAt = (zone, x, z, top) => goTo([zone[0] + x, top + HERO_Y, zone[1] + z])
hero.run(flag(), forever(when(key('w'), move(0.35)), when(key('s'), move(-0.25)), when(key('a'), b('turnLeft', { deg: 6 })), when(key('d'), turn(6))))
hero.run(onKey('c'), b('camFollow', { target: 'self' }))
hero.run(onKey('x'), b('camFree'))
hero.run(on('ir-floresta'), heroAt(FOREST, 0, 9, 0.1), b('pointDir', { deg: 180 }))
hero.run(on('ir-fazenda'), heroAt(FARM, 0, 9, 0.1), b('pointDir', { deg: 180 }))
hero.run(on('ir-templo'), heroAt(TEMPLE, 0, 8, 0.2), b('pointDir', { deg: 180 }))
// No covil o herói para de andar: as setas e o espaço são da batalha.
const SHIELD_Z = 9
hero.run(on('ir-covil'), stopOthers(), heroAt(LAIR, 0, SHIELD_Z, 0.2), b('pointDir', { deg: 180 }))
hero.run(on('defendeu'), repeat(4, rise(0.4)), repeat(4, rise(-0.4)))
hero.run(on('acertou-voce'), say('Ai!'), repeat(3, color('#c4281c'), wait(0.1), color('#a3a2a5'), wait(0.1)), say(''))
hero.run(on('derrota'), b('setRotation', { axis: 'z', deg: 90 }), say('Ai...'))
hero.run(on('festa'), heroAt(HUB, 0, 5, 0.2), b('pointDir', { deg: 0 }), say('VENCEMOS! 🏆'), forever(rise(0.6), wait(0.2), rise(-0.6), turn(90), wait(0.2)))

// ===== Fase 1: floresta, 6 cristais =====
floor('cylinder', '#3f7f3a', FOREST, 34, 34, 0.1, 'Chão da floresta')
const GEM = [1.1, 1.5, 1.1]
const gemSpots = [
  [-9, -5, 0.5, '#ff4fa3'],
  [10, -8, 0.3, '#f5cd30'],
  [-11, 5, 0.4, '#a855f7'],
  [3, -10, 6.5, '#00d4ff'], // acima de um pinheiro
  [9, 3, 0.3, '#ff7a00'],
  [-3, -1, 0.2, '#ffffff'],
]
model('pinheiro', at(FOREST, 3, -10), {})
const gems = gemSpots.map(([x, z, lift, c], i) => {
  const gem = part('block', c, at(FOREST, x, z), GEM, { base: 0.1 + lift, yaw: 45, name: `Cristal ${i + 1}` })
  startsHidden(gem)
  gem.run(on('fase1'), goTo(home(gem)), show(), forever(turn(8)))
  gem.run(clicked(), stopOthers(), ...vanish(), cristais.change(1), pontos.change(10))
  return gem
})
{
  const eye = eyeOf(FOREST, 10)
  const keep = gems.map(home).map((p) => [...p])
  // Espaço do herói e a frente da câmera ficam livres.
  claim('clareira', boxAt([FOREST[0], 3, FOREST[1] + 11], [9, 6, 10]), {})
  for (const [id, count, scale] of [
    ['arvore', 7, [0.8, 1.05]],
    ['carvalho', 7, [0.8, 1.1]],
    ['pinheiro', 6, [0.8, 1.05]],
    ['arvore-outono', 5, [0.8, 1.05]],
    ['arbusto-grande', 4, [0.7, 0.9]],
  ])
    scatter(id, FOREST, count, { ring: [6, 15], scale, keep, eye })
  scatter('pedra', FOREST, 4, { ring: [2, 13], scale: [0.6, 0.8], keep, eye })
  scatter('cogumelo', FOREST, 5, { ring: [1, 10], scale: [1.4, 1.8], keep, eye })
}

// ===== Fase 2: fazenda, 5 bichos fujões =====
floor('block', '#8a6a3f', FARM, 30, 28, 0.1, 'Terreiro')
for (let x = -12; x <= 12; x += 4) model('cerca', at(FARM, x, -13.6), { name: 'Cerca', group: 'cerca' })
for (let z = -11.4; z <= 9; z += 4) for (const x of [-14.6, 14.6]) model('cerca', at(FARM, x, z), { yaw: 90, name: 'Cerca', group: 'cerca' })
model('casa-1', at(FARM, -7, -19), { name: 'Casa da fazenda' })
model('trator', at(FARM, 8, -18), { s: 1.2, yaw: 60 })
for (const [x, z] of [[-2, 9], [12.5, 0], [-12.5, 0]]) model('caixa', at(FARM, x, z), { s: 1.4, yaw: 20 })
// id, escala, centro do círculo, passo, giro por passo, pulo
const animals = [
  ['porco', 2.6, [-8, -7], 0.22, 5, 0],
  ['vaca', 1.8, [8, -8], 0.16, -3.5, 0],
  ['coelho', 3.4, [-8, 6], 0.3, 8, 0.45],
  ['pintinho', 3.8, [8, 6], 0.3, -11, 0],
  ['cachorro', 2.6, [-0.5, 0], 0.3, 6, 0],
]
for (const [id, s, [cx, cz], step, spin, hop] of animals) {
  const radius = step / (Math.abs(spin) * D2R)
  // Starting facing +Z, turning right curves towards -X: the circle's center is at x - radius.
  const [x, z] = at(FARM, cx + Math.sign(spin) * radius, cz)
  const pet = model(id, [x, z], { s, name: id[0].toUpperCase() + id.slice(1), solid: false })
  const [w, h, d] = SIZES[id].map((v) => v * s)
  const across = 2 * radius + Math.max(w, d)
  claim(`caminho do ${id}`, boxAt([FARM[0] + cx, 0.1 + h / 2, FARM[1] + cz], [across, h + hop, across]), {})
  startsHidden(pet)
  const walk = hop ? [move(step), turn(spin), rise(hop), wait(0.07), rise(-hop)] : [move(step), turn(spin)]
  pet.run(on('fase2'), goTo(home(pet)), b('pointDir', { deg: 0 }), show(), forever(...walk))
  pet.run(clicked(), stopOthers(), ...vanish(), bichos.change(1), pontos.change(15))
}

// ===== Fase 3: templo dos enigmas =====
floor('block', '#c9c1b0', TEMPLE, 28, 24, 0.2, 'Piso do templo')
for (const x of [-12, -6, 6, 12]) {
  part('cylinder', '#e8e2d0', at(TEMPLE, x, -9), [1.6, 8, 1.6], { name: 'Coluna' })
  part('block', '#f5cd30', at(TEMPLE, x, -9), [2.2, 0.6, 2.2], { base: 8.2, name: 'Capitel' })
}
part('block', '#d9d2c0', at(TEMPLE, 0, -9), [26.4, 0.8, 2.4], { base: 8.8, name: 'Viga' })
// A cunha é alta no lado -Z dela: girada, os dois lados sobem para o meio.
part('wedge', '#8b2f2f', at(TEMPLE, -6.6, -9), [2.4, 2.6, 13.2], { base: 9.6, yaw: -90, name: 'Telhado' })
part('wedge', '#8b2f2f', at(TEMPLE, 6.6, -9), [2.4, 2.6, 13.2], { base: 9.6, yaw: 90, name: 'Telhado' })
for (const x of [-11, 11]) {
  part('cylinder', '#2c3444', at(TEMPLE, x, 4), [0.6, 2, 0.6], { name: 'Suporte' })
  const fire = part('sphere', '#ff7a00', at(TEMPLE, x, 4), [1, 1.4, 1], { base: 2.2, name: 'Tocha' })
  fire.run(flag(), forever(color('#ff7a00'), size(100), wait(0.15), color('#f5cd30'), size(125), wait(0.15)))
}
const SPOTS = [-6, 0, 6]
for (const x of SPOTS) part('cylinder', '#7d889c', at(TEMPLE, x, -1), [4, 1, 4], { name: 'Pedestal do enigma' })
const ON_PEDESTAL = 1.0 // o pedestal vai de 0,2 a 1,2
const wrong = () => [say('Não sou eu! 😜'), vidas.change(-1), repeat(8, turn(45)), wait(0.6), say('')]
const riddles = [
  [['elefante', 0.9], ['girafa', 1.2, true], ['leao', 2]],
  [['pinguim', 3, true], ['gato', 3.5], ['panda', 2]],
  [['taxi', 0.75], ['trator', 0.9], ['bombeiros', 0.6, true]],
]
const rightAnswers = []
riddles.forEach((options, q) => {
  options.forEach(([id, s, right], i) => {
    const o = model(id, at(TEMPLE, SPOTS[i], -1), { s, lift: ON_PEDESTAL, stage: `enigma${q + 1}`, name: id[0].toUpperCase() + id.slice(1) })
    startsHidden(o)
    const enter = [goTo(home(o)), show()]
    if (right) {
      rightAnswers.push(o)
      o.run(on(`enigma${q + 1}`), ...enter)
      o.run(clicked(), stopOthers(), ...vanish(), acertou.set(1), pontos.change(20))
    } else {
      o.run(on(`enigma${q + 1}`), ...enter)
      o.run(clicked(), ...wrong())
      o.run(on('limpar-enigma'), ...vanish())
    }
  })
})
// Contas: três esferas mostram números seguidos; `certo` diz qual é a resposta.
const orbs = SPOTS.map((x, i) => {
  const orb = part('sphere', ['#a855f7', '#00d4ff', '#4cbf56'][i], at(TEMPLE, x, -1), [2.4, 2.4, 2.4], { base: 0.2 + ON_PEDESTAL, stage: 'conta', name: `Orbe ${i + 1}` })
  const value = () => add(resposta.get(), sub(i + 1, certo.get()))
  startsHidden(orb)
  orb.run(on('conta'), goTo(home(orb)), show(), say(value()))
  orb.run(
    clicked(),
    whenElse(eq(certo.get(), i + 1), [acertou.set(1), pontos.change(20)], [say('Ops!'), vidas.change(-1), wait(0.8), say(value())]),
  )
  orb.run(on('limpar-enigma'), say(''), ...vanish())
  return orb
})

// ===== Fase 4: o dragão =====
floor('cylinder', '#2b2226', LAIR, 34, 34, 0.2, 'Chão do covil')
const LAVA = [-12, 12]
for (const x of LAVA) {
  const lava = part('cylinder', '#ff5a1f', at(LAIR, x, 3), [5, 0.2, 5], { name: 'Lava' })
  lava.run(flag(), forever(color('#ff5a1f'), wait(0.4), color('#f59e0b'), wait(0.4)))
}

const GREEN = '#2f9e44'
const BELLY = '#f2d98b'
const DRAGON_Z = -6
const LIFT = 0.1 // os pés encostam no piso (0,2)
const body = []
/** Dragon pieces are given by their center, and may overlap each other. */
function dragon(shape, c, [x, y, z], scale, yaw = 0, name = 'Dragão') {
  const [wx, wz] = at(LAIR, x, z + DRAGON_Z)
  const o = part(shape, c, [wx, wz], scale, { base: y + LIFT - scale[1] / 2, yaw, name, group: 'dragao' })
  body.push({ o, c })
  return o
}
dragon('sphere', GREEN, [0, 3.6, 0], [6, 5, 5])
dragon('sphere', BELLY, [0, 3.2, 1.2], [4, 3.8, 3.2])
for (const x of [-2.2, 2.2]) {
  dragon('cylinder', GREEN, [x, 1.2, 0.8], [1.6, 2.2, 1.6])
  dragon('block', '#1f6b2e', [x, 0.45, 1.6], [2, 0.7, 2.4])
}
dragon('cylinder', GREEN, [0, 6.4, 1], [2, 3, 2])
const head = dragon('block', GREEN, [0, 8.4, 1.9], [3.4, 2.4, 3], 0, 'Cabeça do dragão')
dragon('block', '#1f6b2e', [0, 7.9, 3.8], [2.4, 1.2, 1.4])
for (const x of [-0.95, 0.95]) {
  dragon('sphere', '#f5cd30', [x, 9, 3.4], [0.8, 0.8, 0.5])
  dragon('sphere', '#111111', [x, 9, 3.65], [0.3, 0.5, 0.2])
  dragon('wedge', '#f2f4f8', [x * 1.3, 10.2, 1.2], [0.6, 1.6, 1])
}
for (const side of [-1, 1]) {
  for (const [dx, dy, w, h] of [[3.9, 6.2, 3.6, 2.6], [6.6, 7.1, 2.4, 1.8]]) {
    const wing = dragon('wedge', '#7a1f2b', [side * dx, dy, -1], [0.3, h, w], side * 90, 'Asa')
    wing.run(flag(), forever(repeat(8, rise(0.14)), repeat(8, rise(-0.14))))
  }
}
for (let i = 0; i < 4; i++) dragon('sphere', GREEN, [2.6 + i * 1.3, 2 - i * 0.35, -2 - i * 0.6], [2 - i * 0.4, 1.8 - i * 0.35, 2 - i * 0.4])
for (let i = 0; i < 3; i++) dragon('wedge', '#f59e0b', [0, 6.5 - i * 0.9, -1.2 - i * 0.6], [0.4, 1, 1], 180)
// Rochas em volta, atrás e dos lados.
for (let i = 0; i < 40; i++) {
  const a = rnd(Math.PI * 0.85, Math.PI * 2.15)
  const h = r(rnd(3, 8))
  const spot = at(LAIR, Math.cos(a) * 15, Math.sin(a) * 15)
  const yaw = r(rnd(0, 360))
  const box = boxAt([spot[0], 0.2 + h / 2, spot[1]], footprint([3, h, 3], yaw))
  if (!solids.some((o) => hits(o.box, box))) part('wedge', '#4a3b42', spot, [3, h, 3], { yaw, name: 'Rocha pontuda' })
}
head.run(on('golpe'), say('💥 AAAI!'), repeat(4, b('turnAxis', { axis: 'z', deg: 8 }), b('turnAxis', { axis: 'z', deg: -8 })), say(join('Vida: ', dragao.get())), wait(0.8), say(''))
head.run(flag(), forever(repeat(10, rise(0.06)), repeat(10, rise(-0.06))))
body.forEach(({ o, c }, i) => {
  const [x, y, z] = home(o)
  o.run(on('golpe'), color('#e8590c'), wait(0.3), color(c))
  o.run(
    on('queda'),
    stopOthers(),
    repeat(6, color('#ffffff'), wait(0.08), color(c), wait(0.08)),
    glide(r(0.8 + (i % 5) * 0.2), [x + rnd(-9, 9), y + rnd(2, 10), z + rnd(-6, 6)]),
    ...vanish(),
  )
})

// Uma bola de fogo, um ataque sorteado por vez, mais rápida com o dragão fraco.
const MOUTH = [LAIR[0], 8, LAIR[1] - 0.2]
const TARGET = [LAIR[0], 0.2 + HERO_Y, LAIR[1] + SHIELD_Z - 2]
const ball = part('sphere', '#ff5a1f', [MOUTH[0], MOUTH[2]], [2, 2, 2], { base: MOUTH[1] - 1, name: 'Bola de fogo', solid: false })
startsHidden(ball)
const ATTACKS = [['left', '⬅️ SETA ESQUERDA'], ['right', '➡️ SETA DIREITA'], ['up', '⬆️ SETA PARA CIMA'], ['space', 'ESPAÇO']]
ball.run(
  on('fogo'),
  goTo(MOUTH),
  color('#ff5a1f'),
  size(100),
  show(),
  ...ATTACKS.map(([, text], i) => when(eq(ataque.get(), i + 1), say(join('Aperte ', text, '!')))),
  glide(add(1.2, div(dragao.get(), 4)), TARGET),
  // Chegou no herói: errou.
  stopOthers(),
  say(''),
  vidas.change(-1),
  send('acertou-voce'),
  ...vanish(),
)
ball.run(
  on('fogo'),
  wait(0.2),
  until(ATTACKS.map(([k], i) => and(eq(ataque.get(), i + 1), key(k))).reduce((x, y) => or(x, y))),
  stopOthers(),
  dragao.change(-1),
  pontos.change(25),
  send('defendeu'),
  say('🛡️ Defendeu!'),
  color('#3da5ff'),
  glide(0.5, MOUTH),
  say(''),
  send('golpe'),
  ...vanish(),
)

// ===== Fogos =====
const fireColors = ['#ff4fa3', '#f5cd30', '#00d4ff', '#4cbf56', '#a855f7', '#ff7a00']
for (let i = 0; i < 12; i++) {
  const spark = part('sphere', fireColors[i % 6], at(HUB, -16.5 + i * 3, -19), [0.8, 0.8, 0.8], { base: 0.6, name: 'Fogo de artifício', solid: false })
  const low = home(spark)
  startsHidden(spark)
  spark.run(on('festa'), wait(r(i * 0.23)), forever(goTo(low), size(60), show(), glide(1, [low[0], r(rnd(10, 16)), low[2]]), repeat(8, grow(40)), hide(), wait(random(0.3, 1.2))))
}

// ===== Relógio e juiz (no pedestal do cristal) =====
const referee = crystal
referee.run(
  on('relogio'),
  forever(
    wait(1),
    tempo.change(-1),
    // Acabou o tempo: perde uma vida e ganha mais 20 segundos.
    when(lt(tempo.get(), 1), vidas.change(-1), tempo.set(20), send('acertou-voce')),
  ),
)
referee.run(on('parar-relogio'), stopOthers())
// Espera um pouco: as vidas da partida anterior ainda podem estar em 0.
referee.run(flag(), wait(0.5), until(lt(vidas.get(), 1)), send('derrota'))

// ===== Narrador (comanda o jogo todo) =====
const guide = model('robo', at(HUB, 4, 5), { s: 1.4, yaw: -15, name: 'Bip, o narrador' })
const GUIDE_Y = (SIZES.robo[1] * 1.4) / 2
const speak = (text, secs = 3) => sayFor(text, secs)
const sit = (zone, x, z, top) => goTo([zone[0] + x, top + GUIDE_Y, zone[1] + z])
const question = (make, symbol) => [...make, acertou.set(0), certo.set(random(1, 3)), say(join('Quanto é ', na.get(), symbol, nb.get(), '?')), send('conta'), until(eq(acertou.get(), 1)), send('limpar-enigma'), speak('Acertou! ⭐', 1.2)]
const riddle = (q, text) => [acertou.set(0), say(text), send(`enigma${q}`), until(eq(acertou.get(), 1)), send('limpar-enigma'), speak('Acertou! ⭐', 1.2)]
guide.run(
  flag(),
  pontos.set(0),
  vidas.set(5),
  cristais.set(0),
  bichos.set(0),
  dragao.set(6),
  tempo.set(0),
  tempo.hide(),
  cristais.hide(),
  bichos.hide(),
  dragao.hide(),
  send('ver-praca'),
  speak('Olá! Eu sou o Bip. Este é o Reino do Cristal...', 3),
  send('roubo'),
  speak('NÃO! O dragão Brasa roubou o nosso Cristal!', 3),
  say('W A S D anda. Você tem 5 vidas. Aperte ESPAÇO para começar!'),
  until(key('space')),
  send('comecar'),
)
// Fases 1 a 3, num segundo script para não ficar um bloco só enorme.
guide.run(
  on('comecar'),
  send('ver-floresta'), send('ir-floresta'), sit(FOREST, 4, 11, 0.1),
  speak('FASE 1: clique nos 6 cristais. Gire a câmera: eles se escondem!', 3.5),
  tempo.set(60), tempo.show(), cristais.show(),
  say('Ache os 6 cristais! ✨'),
  send('fase1'), send('relogio'),
  until(eq(cristais.get(), 6)),
  send('parar-relogio'), pontos.change(tempo.get()), speak(join('Ótimo! Bônus de tempo: ', tempo.get()), 2.5), cristais.hide(),

  send('ver-fazenda'), send('ir-fazenda'), sit(FARM, 4, 11, 0.1),
  speak('FASE 2: o dragão assustou os bichos! Clique nos 5 fujões.', 3.5),
  tempo.set(45), bichos.show(),
  say('Pegue os 5 bichos! 🐷'),
  send('fase2'), send('relogio'),
  until(eq(bichos.get(), 5)),
  send('parar-relogio'), pontos.change(tempo.get()), speak('Todos a salvo!', 2), bichos.hide(), tempo.hide(),

  send('ver-templo'), send('ir-templo'), sit(TEMPLE, 9, 7, 0.2),
  speak('FASE 3: o Templo dos Enigmas. Errar custa uma vida!', 3.5),
  ...riddle(1, 'Tenho pescoço comprido e como folhas lá no alto. Quem sou?'),
  ...riddle(2, 'Sou ave, mas não voo. Adoro gelo. Quem sou?'),
  ...riddle(3, 'Sou vermelho e corro quando tem fogo. Quem sou?'),
  send('chefe'),
)
// As contas são de outra personagem: um objeto guarda no máximo 150 blocos, e
// o app joga fora o que passar ao abrir o arquivo.
const nina = model('pessoa-4', at(TEMPLE, -9, 7), { s: 1.3, yaw: 20, name: 'Mestra Nina' })
nina.run(
  on('chefe'),
  speak('Agora as contas mágicas! Clique na resposta certa.', 3),
  ...question([na.set(random(3, 9)), nb.set(random(3, 9)), resposta.set(add(na.get(), nb.get()))], ' + '),
  ...question([na.set(random(11, 20)), nb.set(random(2, 9)), resposta.set(sub(na.get(), nb.get()))], ' - '),
  ...question([na.set(random(2, 6)), nb.set(random(2, 6)), resposta.set(mul(na.get(), nb.get()))], ' × '),
  send('batalha'),
)
guide.run(
  on('batalha'),
  send('ver-covil'), send('ir-covil'), sit(LAIR, -8, 10, 0.2),
  dragao.show(),
  speak('CHEFE: BRASA! Aperte a tecla pedida ANTES do fogo chegar.', 4),
  say('Use as SETAS e o ESPAÇO!'),
  forever(
    when(lt(dragao.get(), 1), send('vitoria'), stopThis()),
    ataque.set(random(1, 4)),
    sendWait('fogo'),
    wait(0.5),
  ),
)
guide.run(
  on('vitoria'),
  say(''), dragao.hide(), send('queda'), speak('Você derrotou o Brasa!!!', 3.5),
  send('ver-praca'), sit(HUB, 7, 9, 0.2), send('festa'),
  pontos.change(mul(vidas.get(), 50)),
  speak(join('Bônus de vidas: ', mul(vidas.get(), 50)), 3),
  whenElse(gt(pontos.get(), recorde.get()), [recorde.set(pontos.get()), say(join('NOVO RECORDE: ', pontos.get(), ' 🏆'))], [say(join('Você fez ', pontos.get(), ' pontos!'))]),
)
guide.run(on('derrota'), stopOthers(), say(join('Ah, não! 💀 Você fez ', pontos.get(), ' pontos. Aperte ▶!')), wait(0.5), stopAll())

// ---- conferência ----
const LIMIT = Number(/BLOCKS_PER_ACTOR_MAX = (\d+)/.exec(fs.readFileSync(new URL('../../src/config.ts', import.meta.url), 'utf8'))[1])
const count = (bl) => 1 + Object.values(bl.inputs ?? {}).reduce((t, x) => t + count(x), 0) + [bl.cond, ...(bl.body ?? []), ...(bl.else ?? [])].filter(Boolean).reduce((t, x) => t + count(x), 0)
for (const o of objects) {
  const total = o.scripts.reduce((t, sc) => t + sc.blocks.reduce((u, x) => u + count(x), 0), 0)
  if (total > LIMIT) {
    console.error(`${o.name}: ${total} blocos (o app corta acima de ${LIMIT})`)
    process.exitCode = 1
  }
}
const overlaps = []
for (let i = 0; i < solids.length; i++) {
  for (let j = i + 1; j < solids.length; j++) {
    const p = solids[i]
    const q = solids[j]
    if (p.group && p.group === q.group) continue
    if (p.stage && q.stage && p.stage !== q.stage) continue
    // Feito para se apoiar um no outro.
    if (p.name === 'clareira' || q.name === 'clareira') continue
    if (hits(p.box, q.box)) overlaps.push(`${p.name} × ${q.name} em ${p.box.min.map((v) => Math.round(v))}`)
  }
}
if (overlaps.length) {
  console.error('Sobreposições:\n  ' + overlaps.join('\n  '))
  process.exitCode = 1
}

const world = (list, scripts) => ({
  app: 'ablab',
  version: 4,
  savedAt: new Date().toISOString(),
  name: 'A Lenda do Cristal',
  objects: list.map(({ run, scripts: s, ...o }) => {
    const keep = scripts(o, s)
    return keep.length ? { ...o, scripts: keep } : o
  }),
  variables,
})

if (process.argv[2] === 'ver') {
  // One still world per scene: only the cameras run, and only that scene's stage objects stay.
  const staged = new Map()
  for (const o of objects) {
    const q = riddles.findIndex((options) => options.some(([id]) => o.kind === 'model' && o.modelId === id && o.position[0] <= TEMPLE[0] + 6 && o.position[2] === TEMPLE[1] - 1))
    if (q >= 0) staged.set(o, `enigma${q + 1}`)
    if (orbs.includes(o)) staged.set(o, 'conta')
  }
  for (const stage of ['enigma1', 'enigma2', 'enigma3', 'conta']) {
    const list = objects.filter((o) => !staged.has(o) || staged.get(o) === stage)
    const file = path.join(process.argv[3], `ver-${stage}.json`)
    fs.writeFileSync(file, JSON.stringify(world(list, (o, s) => (o.name.startsWith('Câmera') ? s : []))))
    console.log(file)
  }
} else {
  const OUT = fileURLToPath(new URL('./a-lenda-do-cristal.json', import.meta.url))
  fs.writeFileSync(OUT, JSON.stringify(world(objects, (_, s) => s), null, 1))
  console.log(`${OUT}: ${objects.length} objetos, ${objects.reduce((a, o) => a + o.scripts.length, 0)} scripts, ${seq} blocos, ${variables.length} variáveis`)
}
