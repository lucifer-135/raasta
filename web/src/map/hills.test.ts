import { expect, test } from "vitest"
import { MAX_MINUTES, METRES_PER_MINUTE, hillHeights } from "./hills"

const grid = { west: 0, south: 0, cellM: 250, cols: 2, rows: 1 }

test("a cell with no delay stays flat", () => {
  const heights = hillHeights([0, 50], grid)
  expect(heights[0]).toBe(0)
  expect(heights[1]).toBeCloseTo(5 * METRES_PER_MINUTE)
})

test("homes cut off by the flood cannot raise a hill above the cap", () => {
  // A cut-off home counts as a 180-minute trip in the model; delay is in tenths of a minute.
  const heights = hillHeights([1800, MAX_MINUTES * 10], grid)
  expect(heights[0]).toBe(heights[1])
})

test("the delay list must match the grid", () => {
  expect(() => hillHeights([0], grid)).toThrow(/2 cells/)
})
