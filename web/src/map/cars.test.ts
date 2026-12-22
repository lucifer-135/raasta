import { expect, test } from "vitest"
import { CAR_VALUES, MOST_CARS, placeCars, type Trips } from "./cars"

/** Trips along the x axis with a point every 10 metres. */
function trips(...lines: { from: number; step: number; points?: number; y?: number }[]): Trips {
  const points = lines[0].points ?? 101
  const at = new Float32Array(lines.length * points * 2)
  const along = new Float32Array(lines.length * points)
  lines.forEach(({ from, step, y = 0 }, t) => {
    for (let p = 0; p < points; p++) {
      at.set([from + p * step, y], 2 * (t * points + p))
      along[t * points + p] = Math.abs(step) * p
    }
  })
  const flat = new Float32Array(along.length)
  return { count: lines.length, points, at, along, lift: flat, planned: flat, start: () => 0 }
}
const view = { x: 500, y: 0, reach: 5000 }
const run = (of: Trips, travelled = 0, seen = view) => {
  const out = new Float32Array(MOST_CARS * CAR_VALUES)
  const count = placeCars(of, { gap: 100, travelled, apart: 12 }, seen, 0, out)
  return Array.from({ length: count }, (_, i) => [...out.subarray(i * CAR_VALUES, (i + 1) * CAR_VALUES)])
}

test("a car stands at every light of a trip and looks where the trip goes", () => {
  const cars = run(trips({ from: 0, step: 10 }))
  expect(cars).toHaveLength(10)
  cars.forEach(([x, y, dx, dy], i) => {
    expect(x).toBeCloseTo(62 + i * 100, 1) // the bright head of each light
    expect([y, dx, dy]).toEqual([0, 1, 0])
  })
  expect(run(trips({ from: 1000, step: -10 }))[0][2]).toBe(-1)
})

test("cars move with the lights", () => {
  expect(run(trips({ from: 0, step: 10 }), 0.25)[0][0]).toBeCloseTo(87, 1)
})

test("trips on one road share their cars, and those that come the other way keep their own", () => {
  expect(run(trips({ from: 0, step: 10 }, { from: 5, step: 10 }))).toHaveLength(10)
  expect(run(trips({ from: 0, step: 10 }, { from: 1000, step: -10 }))).toHaveLength(20)
})

test("only the cars in view are placed, and never more than there is room for", () => {
  expect(run(trips({ from: 0, step: 10 }), 0, { x: 0, y: 0, reach: 200 })).toHaveLength(2)
  const many = trips(...Array.from({ length: 400 }, (_, i) => ({ from: 0, step: 10, y: i * 20 })))
  expect(run(many).length).toBe(MOST_CARS)
})

test("a home that is cut off sends no car", () => {
  expect(run(trips({ from: 300, step: 0 }))).toHaveLength(0)
})
