import { InstancedBufferGeometry, Vector3 } from "three"
import { expect, test } from "vitest"
import { BYTES_PER_BLOCK, blockTiles, detailAt } from "./buildings"
import { toScene } from "./geometry"
import { TILE_M } from "./tiles"

/** The file the pipeline writes: east, north, side, height in half metres, turn, and one unused byte. */
function file(blocks: { at: [number, number]; side?: number; height?: number }[]): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(blocks.length * BYTES_PER_BLOCK))
  blocks.forEach(({ at, side = 20, height = 12 }, i) => {
    view.setInt16(i * BYTES_PER_BLOCK, at[0], true)
    view.setInt16(i * BYTES_PER_BLOCK + 2, at[1], true)
    view.setUint8(i * BYTES_PER_BLOCK + 4, side)
    view.setUint8(i * BYTES_PER_BLOCK + 5, height)
  })
  return view.buffer
}
const count = (tiles: InstancedBufferGeometry[]) => tiles.reduce((sum, tile) => sum + tile.instanceCount, 0)

test("every block is drawn once, in a tile whose limits hold it", () => {
  const places: [number, number][] = [[-9000, -4000], [100, 100], [130, 100], [9000, 8000]]
  const tiles = blockTiles(file(places.map((at) => ({ at }))))
  expect(tiles).toHaveLength(3)
  expect(count(tiles)).toBe(4)
  const drawn = tiles.flatMap((tile) => {
    const at = tile.getAttribute("aAt")
    return Array.from({ length: at.count }, (_, i) => {
      const place = new Vector3(at.getX(i), at.getY(i), 0)
      expect(tile.boundingSphere!.containsPoint(place)).toBe(true)
      expect(tile.boundingSphere!.radius).toBeLessThan(TILE_M * 1.5)
      return [place.x, place.y]
    })
  })
  for (const at of places) {
    const [x, y] = toScene(...at)
    expect(drawn.some(([dx, dy]) => Math.hypot(dx - x, dy - y) < 1)).toBe(true)
  }
})

test("the biggest buildings come first, so the small ones can be left out from afar", () => {
  const [tile] = blockTiles(file([{ at: [0, 0], height: 8 }, { at: [40, 0], height: 60 }, { at: [80, 0], height: 20 }]))
  const heights = Array.from({ length: 3 }, (_, i) => tile.getAttribute("aSize").getY(i))
  expect(heights).toEqual([60, 20, 8])
})

test("a tile far away draws fewer blocks and never none", () => {
  // Past 1 by enough for the smallest block, which is still growing at 1, to stand at its full height.
  expect(detailAt(1)).toBeCloseTo(1.125)
  expect(detailAt(60)).toBeLessThan(detailAt(12))
  expect(detailAt(1000)).toBeGreaterThan(0)
})

test("a file that was cut short is refused", () => {
  expect(() => blockTiles(new ArrayBuffer(13))).toThrow("buildings.bin")
})
