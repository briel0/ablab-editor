import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import * as subset from '../src/scene/r3fThree'

// SVG / HTML tags that happen to share a name with a three.js class.
const NOT_THREE = new Set(['path', 'line', 'audio', 'source'])

const tsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsx(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [],
  )

describe('r3fThree', () => {
  it('has the class of every 3D JSX tag in the app', () => {
    const missing = new Set<string>()
    for (const file of tsx('src')) {
      if (file.includes('dev')) continue // not in the production build
      for (const [, tag] of readFileSync(file, 'utf8').matchAll(/<([a-z][A-Za-z0-9]*)[\s/>]/g)) {
        const name = tag[0].toUpperCase() + tag.slice(1)
        if (!NOT_THREE.has(tag) && name in THREE && !(name in subset)) missing.add(`${tag} (${file})`)
      }
    }
    expect([...missing]).toEqual([])
  })
})
