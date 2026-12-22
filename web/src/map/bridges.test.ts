import { expect, test } from "vitest"
import type { City } from "../data/types"
import { HALF_LENGTH_M, RAIL_LIFT, findDecks, liftAt, pillarsOf, raisedRail } from "./bridges"
import { toScene } from "./geometry"

// A railway along the east-west axis. One road crosses it at a listed bridge, another far from any.
const city = {
  roads: [
    { id: 0, cls: "primary", name: "", path: [0, -1000, 0, 1000] },
    { id: 1, cls: "primary", name: "", path: [3000, -1000, 3000, 1000] },
  ],
  rail: [[-5000, 0, 5000, 0]],
  bridges: [{ id: "naya", name: "Naya Flyover", at: [10, 20], reportedAs: "Naya Pul" }],
} as unknown as City

test("only the road that crosses the railway at a listed bridge gets a deck", () => {
  const decks = findDecks(city)
  expect(decks).toHaveLength(1)
  expect(decks[0].bridgeId).toBe("naya")
})

test("a deck is highest over the railway and meets the ground at both ends", () => {
  const [deck] = findDecks(city)
  expect(Math.max(...deck.lift)).toBeCloseTo(1)
  expect(deck.lift[0]).toBeCloseTo(0)
  expect(deck.lift.at(-1)).toBeCloseTo(0)
})

test("traffic on a deck rises with it and traffic beside it stays on the ground", () => {
  const decks = findDecks(city)
  expect(liftAt(decks, ...toScene(0, 0))).toBeCloseTo(1)
  expect(liftAt(decks, ...toScene(0, 2 * HALF_LENGTH_M))).toBe(0)
  expect(liftAt(decks, ...toScene(400, 0))).toBe(0)
})

test("the railway stands on a bank that opens where the flooded road passes under it", () => {
  const road = toScene(0, -100)
  const [near, far] = raisedRail([[-5000, 0, 5000, 0], [2000, -900, 2000, 900]], [...road, ...toScene(0, 100)])
  const at = (metres: number) => {
    const x = toScene(metres, 0)[0]
    const away = near.lift!.map((_, i) => Math.abs(near.points[2 * i] - x))
    return away.indexOf(Math.min(...away))
  }
  expect(near.lift![at(0)]).toBeCloseTo(RAIL_LIFT, 2)
  expect(near.clear![at(0)]).toBe(true)
  expect(near.clear![at(40)]).toBe(false)
  expect(near.lift![at(40)]).toBeGreaterThan(RAIL_LIFT * 0.9)
  expect(near.lift![at(1000)]).toBe(0)
  // The planned bridge crosses the same place and has to clear the trains.
  expect(RAIL_LIFT).toBeLessThan(0.6)
  expect(Math.max(...far.lift!)).toBe(0)
})

test("pillars stand under the part of a deck that is clear of the ground, and not on the tracks", () => {
  const [deck] = findDecks(city)
  const pillars = pillarsOf(deck, city.rail.map((line) => [...toScene(line[0], line[1]), ...toScene(line[2], line[3])]))
  expect(pillars.length).toBeGreaterThan(3)
  for (const { x, y, lift } of pillars) {
    expect(lift).toBeGreaterThan(0.6)
    expect(Math.abs(y - toScene(0, 0)[1])).toBeGreaterThan(8)
    expect(Math.abs(x - toScene(0, 0)[0])).toBeLessThan(1)
  }
})
