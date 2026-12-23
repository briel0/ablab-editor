// What each block looks like in the editor: category, colors and label, as
// close to Scratch 3 as we can (its pt-BR wording and colors). Only the editor
// chunk imports this file.

import { t } from '../i18n'
import type { Phrase } from '../i18n'
import { OPS, SELF } from './ast'
import type { Block, Op } from './ast'

export type Category = 'motion' | 'looks' | 'events' | 'control' | 'operators' | 'variables'

export const CATEGORIES: { id: Category; name: () => string }[] = [
  { id: 'motion', name: () => t('Movimento') },
  { id: 'looks', name: () => t('Aparência') },
  { id: 'events', name: () => t('Eventos') },
  { id: 'control', name: () => t('Controle') },
  { id: 'operators', name: () => t('Operadores') },
  { id: 'variables', name: () => t('Variáveis') },
]

interface View {
  cat: Category
  /** Label with `{arg}` where each argument goes, `{cond}` for the hexagon slot, `{flag}` for 🏁. */
  label: () => string
  /** Second row of an ifElse ("senão"). */
  label2?: () => string
  /** Default arguments in the palette. */
  defaults?: Record<string, number | string>
}

const L = (p: Phrase) => () => t(p)

export const VIEW: Record<Op, View> = {
  add: { cat: 'operators', label: L('{a} + {b}'), defaults: { a: '', b: '' } },
  sub: { cat: 'operators', label: L('{a} − {b}'), defaults: { a: '', b: '' } },
  mul: { cat: 'operators', label: L('{a} × {b}'), defaults: { a: '', b: '' } },
  div: { cat: 'operators', label: L('{a} ÷ {b}'), defaults: { a: '', b: '' } },
  random: { cat: 'operators', label: L('número aleatório entre {from} e {to}'), defaults: { from: 1, to: 10 } },
  round: { cat: 'operators', label: L('arredonde {a}'), defaults: { a: '' } },
  join: { cat: 'operators', label: L('junte {a} com {b}'), defaults: { a: t('maçã '), b: t('banana') } },
  lt: { cat: 'operators', label: L('{a} < {b}'), defaults: { a: 0, b: 50 } },
  eq: { cat: 'operators', label: L('{a} = {b}'), defaults: { a: 0, b: 50 } },
  gt: { cat: 'operators', label: L('{a} > {b}'), defaults: { a: 0, b: 50 } },
  and: { cat: 'operators', label: L('{a} e {b}') },
  or: { cat: 'operators', label: L('{a} ou {b}') },
  not: { cat: 'operators', label: L('não {a}') },

  variable: { cat: 'variables', label: L('{var}') },
  setVar: { cat: 'variables', label: L('mude {var} para {value}'), defaults: { value: 0 } },
  changeVar: { cat: 'variables', label: L('adicione {by} a {var}'), defaults: { by: 1 } },
  showVar: { cat: 'variables', label: L('mostre a variável {var}') },
  hideVar: { cat: 'variables', label: L('esconda a variável {var}') },

  move: { cat: 'motion', label: L('mova {steps} passos'), defaults: { steps: 1 } },
  rise: { cat: 'motion', label: L('suba {steps} passos'), defaults: { steps: 1 } },
  turnRight: { cat: 'motion', label: L('gire ↻ {deg} graus'), defaults: { deg: 15 } },
  turnLeft: { cat: 'motion', label: L('gire ↺ {deg} graus'), defaults: { deg: 15 } },
  turnAxis: { cat: 'motion', label: L('gire no eixo {axis} {deg} graus'), defaults: { axis: 'x', deg: 15 } },
  setRotation: { cat: 'motion', label: L('mude a rotação {axis} para {deg}'), defaults: { axis: 'x', deg: 0 } },
  pointDir: { cat: 'motion', label: L('aponte para a direção {deg}'), defaults: { deg: 0 } },
  pointTo: { cat: 'motion', label: L('aponte para {target}'), defaults: { target: SELF } },
  goTo: { cat: 'motion', label: L('vá para x: {x} y: {y} z: {z}'), defaults: { x: 0, y: 0, z: 0 } },
  goToObj: { cat: 'motion', label: L('vá para {target}'), defaults: { target: SELF } },
  glide: { cat: 'motion', label: L('deslize por {secs} segs. até x: {x} y: {y} z: {z}'), defaults: { secs: 1, x: 0, y: 0, z: 0 } },
  changeBy: { cat: 'motion', label: L('adicione {by} a {axis}'), defaults: { axis: 'x', by: 1 } },
  setTo: { cat: 'motion', label: L('mude {axis} para {to}'), defaults: { axis: 'x', to: 0 } },
  camFollow: { cat: 'motion', label: L('câmera segue {target}'), defaults: { target: SELF } },
  camFree: { cat: 'motion', label: L('câmera solta') },

  sayFor: { cat: 'looks', label: L('diga {text} por {secs} segundos'), defaults: { text: t('Olá!'), secs: 2 } },
  say: { cat: 'looks', label: L('diga {text}'), defaults: { text: t('Olá!') } },
  thinkFor: { cat: 'looks', label: L('pense {text} por {secs} segundos'), defaults: { text: t('Hmm...'), secs: 2 } },
  think: { cat: 'looks', label: L('pense {text}'), defaults: { text: t('Hmm...') } },
  setColor: { cat: 'looks', label: L('mude a cor para {color}'), defaults: { color: '#c4281c' } },
  setSize: { cat: 'looks', label: L('mude o tamanho para {pct} %'), defaults: { pct: 100 } },
  changeSize: { cat: 'looks', label: L('mude o tamanho por {by}'), defaults: { by: 10 } },
  show: { cat: 'looks', label: L('mostre') },
  hide: { cat: 'looks', label: L('esconda') },

  flag: { cat: 'events', label: L('quando {flag} for clicado') },
  key: { cat: 'events', label: L('quando a tecla {key} for pressionada'), defaults: { key: 'space' } },
  clicked: { cat: 'events', label: L('quando este objeto for clicado') },
  receive: { cat: 'events', label: L('quando receber {msg}'), defaults: { msg: 'mensagem1' } },
  broadcast: { cat: 'events', label: L('transmita {msg}'), defaults: { msg: 'mensagem1' } },
  broadcastWait: { cat: 'events', label: L('transmita {msg} e espere'), defaults: { msg: 'mensagem1' } },

  wait: { cat: 'control', label: L('espere {secs} seg'), defaults: { secs: 1 } },
  repeat: { cat: 'control', label: L('repita {times} vezes'), defaults: { times: 10 } },
  forever: { cat: 'control', label: L('sempre') },
  if: { cat: 'control', label: L('se {cond} então') },
  ifElse: { cat: 'control', label: L('se {cond} então'), label2: L('senão') },
  waitUntil: { cat: 'control', label: L('espere até que {cond}') },
  stop: { cat: 'control', label: L('pare {what}'), defaults: { what: 'all' } },
  keyPressed: { cat: 'control', label: L('tecla {key} pressionada?'), defaults: { key: 'space' } },
}

/** Palette order (with a gap before each `null`), like Scratch's flyout. */
export const PALETTE: Record<Category, (Op | null)[]> = {
  operators: ['add', 'sub', 'mul', 'div', null, 'random', null, 'gt', 'lt', 'eq', null, 'and', 'or', 'not', null, 'join', 'round'],
  // For the first variable; the palette adds "Criar" and the round blocks above.
  variables: ['setVar', 'changeVar', null, 'showVar', 'hideVar'],
  motion: ['move', 'rise', null, 'turnRight', 'turnLeft', 'turnAxis', 'setRotation', null, 'goToObj', 'goTo', 'glide', null, 'pointDir', 'pointTo', null, 'changeBy', 'setTo', null, 'camFollow', 'camFree'],
  looks: ['sayFor', 'say', 'thinkFor', 'think', null, 'setColor', null, 'changeSize', 'setSize', null, 'show', 'hide'],
  events: ['flag', 'key', 'clicked', null, 'receive', 'broadcast', 'broadcastWait'],
  control: ['wait', null, 'repeat', 'forever', null, 'if', 'ifElse', 'waitUntil', null, 'stop', null, 'keyPressed'],
}

/** A new block as it comes out of the palette. */
export function paletteBlock(op: Op, overrides?: Record<string, number | string>): Block {
  const spec = OPS[op] as { shape: string; args?: Record<string, string>; cond?: true; else?: true }
  const b: Block = { id: 'p-' + op, op }
  if (spec.args) b.args = { ...VIEW[op].defaults, ...overrides }
  if (spec.cond) b.cond = null
  if (spec.shape === 'c') b.body = []
  if (spec.else) b.else = []
  return b
}

export const KEY_NAMES: Record<string, () => string> = {
  space: L('espaço'),
  up: L('seta para cima'),
  down: L('seta para baixo'),
  left: L('seta para esquerda'),
  right: L('seta para direita'),
  any: L('qualquer'),
}

export const STOP_NAMES: Record<string, () => string> = {
  all: L('todos'),
  this: L('este script'),
  others: L('outros scripts no objeto'),
}
