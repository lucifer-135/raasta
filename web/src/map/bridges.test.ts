import { expect, test } from "vitest"
import type { City } from "../data/types"
import { HALF_LENGTH_M, findDecks, liftAt } from "./bridges"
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
