import { expect, test } from "vitest"
import type { City } from "../data/types"
import { locationPoint } from "./location"

const city = { spots: [{ id: "panki", lines: [[0, 0, 10, 0], [0, 0, 100, 0, 200, 40]] }] } as unknown as City

test("a known spot is placed in the middle of its longest road", () => {
  expect(locationPoint(city, { kind: "spot", spotId: "panki" })).toEqual([100, 0])
})

test("a clicked place keeps its point, and nothing chosen has none", () => {
  expect(locationPoint(city, { kind: "map", at: [5, 6] })).toEqual([5, 6])
  expect(locationPoint(city, { kind: "map", at: null })).toBeNull()
  expect(locationPoint(city, { kind: "none" })).toBeNull()
})
