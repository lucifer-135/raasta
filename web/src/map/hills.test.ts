import { expect, test } from "vitest"
import { toScene } from "./geometry"
import { MAX_MINUTES, METRES_PER_MINUTE, heightAt, hillHeights, reliefHeights, reliefShape, smoothDelay } from "./hills"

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

const square = { west: 0, south: 0, cellM: 250, cols: 9, rows: 9 }
const middle = 4 * 9 + 4

test("a cell without homes takes its height from the cells around it", () => {
  const delay = new Array<number>(81).fill(50)
  delay[middle] = 0
  expect(smoothDelay(delay, square)[middle]).toBeCloseTo(50, 0)
})

test("smoothing leaves an even area as it was", () => {
  expect(smoothDelay(new Array<number>(81).fill(50), square)[middle]).toBeCloseTo(50, 0)
})

test("smoothing leaves the ground flat away from any delay", () => {
  const delay = new Array<number>(81).fill(0)
  delay[0] = 50
  expect(smoothDelay(delay, square)[middle]).toBe(0)
  expect(smoothDelay(delay, square)[80]).toBe(0)
})

test("the drawn ground keeps the delay of an even area", () => {
  const heights = reliefHeights(new Array<number>(81).fill(50), square)
  const [x, y] = toScene(1125, 1125)
  expect(heightAt(heights, reliefShape(square), x, y)).toBeCloseTo(5 * METRES_PER_MINUTE, 0)
})

test("the drawn ground slopes down to nothing outside the study area", () => {
  const heights = reliefHeights(new Array<number>(81).fill(50), square)
  const shape = reliefShape(square)
  const [justOutside, y] = toScene(-300, 1125)
  expect(heightAt(heights, shape, justOutside, y)).toBeGreaterThan(0)
  expect(heightAt(heights, shape, justOutside, y)).toBeLessThan(5 * METRES_PER_MINUTE)
  expect(heightAt(heights, shape, ...toScene(-20_000, 1125))).toBe(0)
})
