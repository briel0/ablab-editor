// "Grudar": a set of pieces that moves as one. Each piece has `group`, the id
// of the leader piece; the leader holds the set's blocks, so the set is one
// actor. No nesting. No three.js and no store here (tests run it directly).

import type { SceneObject, ScriptMap } from './store'

type Objects = Record<string, SceneObject>

/** The actor an object belongs to: its group's leader, or itself. */
export const leaderOf = (objects: Objects, id: string) => objects[id]?.group ?? id

/** Every piece of the set `id` is in (just `id` when it is loose). */
export function membersOf(objects: Objects, order: readonly string[], id: string): string[] {
  const group = objects[id]?.group
  return group ? order.filter((o) => objects[o].group === group) : [id]
}

/** Which actor each script was on, and where: what the world's undo restores. */
export type Owners = Record<string, { actor: string; x: number; y: number }>

export function ownersOf(scripts: ScriptMap, ids: ReadonlySet<string>): Owners {
  const out: Owners = {}
  for (const [actor, list] of Object.entries(scripts))
    for (const s of list) if (ids.has(s.id)) out[s.id] = { actor, x: s.x, y: s.y }
  return out
}

/** Puts scripts back on their owners, keeping whatever was edited in them since. */
export function redistribute(scripts: ScriptMap, owners: Owners): ScriptMap {
  const out: ScriptMap = {}
  for (const [actor, list] of Object.entries(scripts))
    for (const s of list) {
      const was = owners[s.id]
      ;(out[was?.actor ?? actor] ??= []).push(was && was.actor !== actor ? { ...s, x: was.x, y: was.y } : s)
    }
  return out
}

/** Moves all of `from`'s scripts to `to`, to the right of what is there. */
export function moveScripts(scripts: ScriptMap, from: string, to: string): ScriptMap {
  const moving = scripts[from]
  if (!moving?.length || from === to) return scripts
  const staying = scripts[to] ?? []
  const shift = staying.length
    ? Math.max(...staying.map((s) => s.x)) + 320 - Math.min(...moving.map((s) => s.x))
    : 0
  const out = { ...scripts, [to]: [...staying, ...moving.map((s) => ({ ...s, x: s.x + shift }))] }
  delete out[from]
  return out
}

/**
 * Takes pieces out of their sets (ungrouped or deleted): the blocks stay with
 * the set, which gets a new leader if needed, and a set of one stops being one.
 */
export function leaveGroups(objects: Objects, order: readonly string[], scripts: ScriptMap, leaving: ReadonlySet<string>) {
  const next: Objects = { ...objects }
  let blocks = scripts
  const groups = new Set([...leaving].map((id) => objects[id]?.group).filter((g): g is string => !!g))
  for (const group of groups) {
    const staying = order.filter((id) => objects[id].group === group && !leaving.has(id))
    if (!staying.length) continue
    const leader = leaving.has(group) ? staying[0] : group
    blocks = moveScripts(blocks, group, leader)
    for (const id of staying) next[id] = { ...objects[id], group: staying.length > 1 ? leader : undefined }
  }
  for (const id of leaving) if (next[id]?.group) next[id] = { ...next[id], group: undefined }
  return { objects: next, scripts: blocks }
}
