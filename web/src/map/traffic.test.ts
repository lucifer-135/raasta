import { expect, test } from "vitest"
import { toScene } from "./geometry"
import { DRAWN_POINTS, POINTS_PER_TRIP, tripsToScene } from "./traffic"

/** A trip whose 32 points bunch up near the start and leave one long gap, as a bend makes them do. */
const bunched = Array.from({ length: POINTS_PER_TRIP }, (_, p) => [p < POINTS_PER_TRIP - 1 ? p * 10 : 6000, 0]).flat()

test("a drawn trip has evenly spaced points, so it follows hills and bridges everywhere", () => {
  const points = tripsToScene([bunched])
  expect(points).toHaveLength(DRAWN_POINTS * 2)
  const gaps = Array.from({ length: DRAWN_POINTS - 1 }, (_, p) => points[2 * p + 2] - points[2 * p])
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.1)
  const [end] = toScene(6000, 0)
  expect(points[2 * DRAWN_POINTS - 2]).toBeCloseTo(end, 1)
})

test("a home that is cut off keeps its trip at the front door", () => {
  const points = tripsToScene([Array.from({ length: POINTS_PER_TRIP }, () => [500, 700]).flat()])
  const [x, y] = toScene(500, 700)
  expect(points[0]).toBeCloseTo(x, 1)
  expect(points[2 * DRAWN_POINTS - 1]).toBeCloseTo(y, 1)
})

test("a trip with the wrong number of points is refused", () => {
  expect(() => tripsToScene([[0, 0, 1, 1]])).toThrow(/2 points/)
})
