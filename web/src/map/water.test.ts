import { expect, test } from "vitest"
import { SHORE_M, waterField, type WaterShape } from "./water"

const shape: WaterShape = { cols: 50, rows: 40, west: 0, south: 0, cellM: 20 }
const square = [200, 200, 500, 200, 500, 500, 200, 500, 200, 200]
const at = (field: Uint8Array, x: number, y: number) =>
  field[Math.floor(y / shape.cellM) * shape.cols + Math.floor(x / shape.cellM)] - SHORE_M

test("the field gives metres to the shore, above zero in the water and below it outside", () => {
  const field = waterField([square], shape)
  expect(at(field, 350, 350)).toBeCloseTo(150, 0)
  expect(at(field, 210, 350)).toBeCloseTo(10, 0)
  expect(at(field, 190, 350)).toBeCloseTo(-10, 0)
  expect(at(field, 900, 700)).toBe(-SHORE_M)
})

test("where two flooded places meet, neither cuts a dry gap into the other", () => {
  const beside = square.map((value, i) => (i % 2 === 0 ? value + 200 : value))
  const both = waterField([square, beside], shape)
  expect(at(both, 490, 350)).toBeGreaterThan(0)
  expect(at(both, 490, 350)).toBe(at(waterField([beside], shape), 490, 350))
})

test("no flood leaves no water, and a place at the edge of the map does not break it", () => {
  expect(waterField([], shape).every((value) => value === 0)).toBe(true)
  expect(at(waterField([[-100, -100, 100, -100, 100, 100, -100, 100, -100, -100]], shape), 10, 10)).toBeGreaterThan(0)
})
