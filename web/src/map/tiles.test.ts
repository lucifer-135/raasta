import { BufferAttribute, BufferGeometry, MeshBasicMaterial, Vector3 } from "three"
import { expect, test } from "vitest"
import { MAX_MINUTES, METRES_PER_MINUTE } from "./hills"
import { TILE_M, tiled } from "./tiles"

/** A row of triangles, one every `step` metres to the east. */
function row(count: number, step: number): BufferGeometry {
  const position: number[] = []
  for (let i = 0; i < count; i++) position.push(i * step, 0, 0, i * step + 10, 0, 0, i * step, 10, 0)
  const geometry = new BufferGeometry()
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3))
  geometry.setIndex(Array.from({ length: count * 3 }, (_, i) => i))
  return geometry
}

const meshes = (geometry: BufferGeometry) => tiled(geometry, new MeshBasicMaterial(), 3)

test("every triangle is drawn once, however the map is cut", () => {
  const drawn = meshes(row(40, 500)).flatMap((mesh) => Array.from(mesh.geometry.index!.array))
  expect(drawn.sort((a, b) => a - b)).toEqual(Array.from({ length: 120 }, (_, i) => i))
})

test("a tile is small enough to be skipped when it is out of view", () => {
  const cut = meshes(row(40, 500))
  expect(cut.length).toBe(Math.ceil((40 * 500) / TILE_M))
  expect(cut.every((mesh) => mesh.frustumCulled && mesh.renderOrder === 3)).toBe(true)
})

test("a tile's limits hold its triangles at the foot and at the top of the highest hill", () => {
  for (const mesh of meshes(row(40, 500))) {
    const limits = mesh.geometry.boundingSphere!
    const position = mesh.geometry.attributes.position
    for (const vertex of mesh.geometry.index!.array) {
      for (const height of [0, MAX_MINUTES * METRES_PER_MINUTE]) {
        const at = new Vector3(position.getX(vertex), position.getY(vertex), height)
        expect(limits.containsPoint(at)).toBe(true)
      }
    }
  }
})

test("an empty geometry gives nothing to draw", () => {
  expect(meshes(row(0, 1))).toHaveLength(0)
})
