import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshLambertMaterial, Texture } from 'three'
import { mergeParts } from '../src/scene/mergeParts'
import type { ModelPart } from '../src/scene/mergeParts'
import { edgesFor } from '../src/scene/edges'

const piece = (color: string, x: number, extra = {}) => {
  const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ color, ...extra }))
  m.material.name = color
  m.position.x = x
  return m
}
const meshesOf = (g: Group) => g.children.filter((c): c is Mesh => (c as Mesh).isMesh)

describe('mergeParts', () => {
  it('makes one mesh and keeps which vertices are which piece', () => {
    const g = new Group()
    g.add(piece('#ff0000', 0), piece('#00ff00', 3, { transparent: true, opacity: 0.5 }))
    mergeParts(g)
    const [m, ...rest] = meshesOf(g)
    expect(rest).toHaveLength(0)
    const parts = m.geometry.userData.parts as ModelPart[]
    expect(parts.map((p) => [p.name, p.start, p.count, p.opacity])).toEqual([['#ff0000', 0, 24, 1], ['#00ff00', 24, 24, 0.5]])
    const color = m.geometry.attributes.color
    expect([color.getX(0), color.getY(0)]).toEqual([1, 0])
    expect([color.getX(24), color.getY(24)]).toEqual([0, 1])
    // The second piece kept its place.
    m.geometry.computeBoundingBox()
    expect(m.geometry.boundingBox!.max.x).toBeCloseTo(3.5)
    // Edge lines of both boxes: 12 each, 2 points per line.
    expect(edgesFor(m.geometry).attributes.position.count).toBe(48)
  })

  it('leaves textured pieces alone', () => {
    const g = new Group()
    g.add(piece('#ffffff', 0, { map: new Texture() }), piece('#ff0000', 2))
    mergeParts(g)
    expect(meshesOf(g)).toHaveLength(2)
  })
})
