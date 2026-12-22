import type { City, Spot } from "../data/types"
import { pathToScene, subdivide, toScene } from "./geometry"

/** The flooded place where a road bridge is planned. */
export const PLANNED_BRIDGE_SPOT = "juhi-khalwa"

/** Half the length of a drawn deck, ramps included. Drawn larger than life, like its height. */
export const HALF_LENGTH_M = 260
const DECK_STEP_M = 20
// A listed bridge point can sit on either carriageway or on a ramp, so the crossing is near it, not on it.
const MAX_FROM_LISTED_M = 400
// A drawn trip follows its road to within a few tens of metres, not exactly.
const TRIP_REACH_M = 45

/** How high the railway stands where a road passes under it, as a share of the height of a flyover. */
export const RAIL_LIFT = 0.42
const LEVEL_M = 90 // the railway keeps this height so far to both sides of the road, then slopes down
const BANK_ENDS_M = 330
const HALF_OPENING_M = 13
const BANK_STEP_M = 6
const TRACK_STEP_M = 80 // often enough to follow the ground
/** The solid ramps of a flyover end at this height, and the rest of it stands clear of the ground. */
export const RAMP_LIFT = 0.6
const PILLAR_GAP_M = 38
const TRACK_ROOM_M = 9

/** A road's raised stretch over the railway: scene metres, and how far up each point is, 0 to 1. */
export type Deck = { bridgeId: string; points: number[]; lift: number[] }

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const liftAlong = (metres: number) => 1 - smoothstep(0.25, 1, Math.abs(metres) / HALF_LENGTH_M)

/** Where segment p-q crosses segment r-s, as a share of p-q, or null. */
function crossing(p: number[], q: number[], r: number[], s: number[]): number | null {
  const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
  if (d === 0) return null
  const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
  const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}

/** The stretch of a path within HALF_LENGTH_M of the point `centre` metres along it. */
function deckAround(bridgeId: string, path: number[], centre: number): Deck {
  const deck: Deck = { bridgeId, points: [], lift: [] }
  let start = 0
  for (let i = 2; i < path.length; i += 2) {
    const [x0, y0, x1, y1] = path.slice(i - 2, i + 2)
    const length = Math.hypot(x1 - x0, y1 - y0)
    // Only the part of this segment that belongs to the deck, so the deck ends exactly on the road.
    const from = Math.max(start, centre - HALF_LENGTH_M)
    const to = Math.min(start + length, centre + HALF_LENGTH_M)
    if (length > 0 && from < to) {
      const pieces = Math.ceil((to - from) / DECK_STEP_M)
      for (let k = deck.lift.length === 0 ? 0 : 1; k <= pieces; k++) {
        const along = from + ((to - from) * k) / pieces
        const share = (along - start) / length
        deck.points.push(x0 + (x1 - x0) * share, y0 + (y1 - y0) * share)
        deck.lift.push(liftAlong(along - centre))
      }
    }
    start += length
  }
  return deck
}

/** The deck of every road that crosses the railway at one of the city's listed bridges. */
export function findDecks(city: City): Deck[] {
  const rail = city.rail.map(pathToScene)
  const listed = city.bridges.map((b) => ({ id: b.id, at: toScene(...b.at) }))
  const decks: Deck[] = []
  for (const road of city.roads) {
    const path = pathToScene(road.path)
    let along = 0
    let best: { id: string; centre: number; distance: number } | null = null
    for (let i = 2; i < path.length; i += 2) {
      const p = path.slice(i - 2, i)
      const q = path.slice(i, i + 2)
      const length = Math.hypot(q[0] - p[0], q[1] - p[1])
      const near = listed.filter((b) => Math.hypot(p[0] - b.at[0], p[1] - b.at[1]) < MAX_FROM_LISTED_M + length)
      for (const line of near.length > 0 ? rail : []) {
        for (let j = 2; j < line.length; j += 2) {
          const t = crossing(p, q, line.slice(j - 2, j), line.slice(j, j + 2))
          if (t === null) continue
          const at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
          for (const bridge of near) {
            const distance = Math.hypot(at[0] - bridge.at[0], at[1] - bridge.at[1])
            if (distance < MAX_FROM_LISTED_M && (!best || distance < best.distance))
              best = { id: bridge.id, centre: along + length * t, distance }
          }
        }
      }
      along += length
    }
    if (best) decks.push(deckAround(best.id, path, best.centre))
  }
  return decks
}

/** The bridge planned at a flooded underpass, drawn straight along the road it would replace. */
export function plannedDeck(spot: Spot): Deck {
  const [x0, y0, x1, y1] = [...pathToScene(spot.lines[0]).slice(0, 2), ...pathToScene(spot.lines[0]).slice(-2)]
  const length = Math.hypot(x1 - x0, y1 - y0)
  const [dx, dy] = [((x1 - x0) / length) * HALF_LENGTH_M, ((y1 - y0) / length) * HALF_LENGTH_M]
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]
  return deckAround(spot.id, [x - dx, y - dy, x + dx, y + dy], HALF_LENGTH_M)
}

/** How far a trip at this point rises to follow a deck, 0 to 1. */
export function liftAt(decks: Deck[], x: number, y: number): number {
  let lift = 0
  let nearest = TRIP_REACH_M
  for (const deck of decks) {
    const middle = 2 * Math.floor(deck.lift.length / 2)
    // Most points are nowhere near a bridge, and this runs for every point of every trip.
    if (Math.hypot(deck.points[middle] - x, deck.points[middle + 1] - y) > HALF_LENGTH_M + TRIP_REACH_M) continue
    for (let i = 0; i < deck.lift.length; i++) {
      const distance = Math.hypot(deck.points[2 * i] - x, deck.points[2 * i + 1] - y)
      if (distance >= nearest) continue
      nearest = distance
      lift = deck.lift[i]
    }
  }
  return lift
}

/** A railway line with its height, and the points where the bank under it is open. */
export type RaisedLine = { points: number[]; lift: number[]; clear: boolean[] }

/**
 * The railway on a bank around the flooded underpass, with an opening for the road, all in scene metres.
 * Without it the road would seem to cross the tracks on the level, and nobody would see why it floods.
 */
export function raisedRail(rail: number[][], road: number[]): RaisedLine[] {
  const [x0, y0, x1, y1] = [...road.slice(0, 2), ...road.slice(-2)]
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]
  const length = Math.hypot(x1 - x0, y1 - y0)
  const fromMiddle = (px: number, py: number) => Math.hypot(px - x, py - y)
  const fromRoad = (px: number, py: number) => Math.abs((px - x0) * (y1 - y0) - (py - y0) * (x1 - x0)) / length
  return rail.map((line) => {
    const path = subdivide(line, TRACK_STEP_M)
    const points = path.slice(0, 2)
    for (let i = 2; i < path.length; i += 2) {
      const piece = path.slice(i - 2, i + 2)
      const near = fromMiddle(piece[0], piece[1]) < BANK_ENDS_M + TRACK_STEP_M
      points.push(...subdivide(piece, near ? BANK_STEP_M : Infinity).slice(2))
    }
    const each = <T>(of: (px: number, py: number) => T) =>
      Array.from({ length: points.length / 2 }, (_, i) => of(points[2 * i], points[2 * i + 1]))
    return {
      points,
      lift: each((px, py) => RAIL_LIFT * (1 - smoothstep(LEVEL_M, BANK_ENDS_M, fromMiddle(px, py)))),
      clear: each((px, py) => fromRoad(px, py) < HALF_OPENING_M && fromMiddle(px, py) < BANK_ENDS_M),
    }
  })
}

const distanceToLine = (line: number[], x: number, y: number) => {
  let nearest = Infinity
  for (let i = 2; i < line.length; i += 2) {
    const [ax, ay, bx, by] = line.slice(i - 2, i + 2)
    const [dx, dy] = [bx - ax, by - ay]
    const share = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * share, y - ay - dy * share))
  }
  return nearest
}

/** A pillar under a deck: its place, the direction of the road over it, and the height of the deck there. */
export type Pillar = { x: number; y: number; dx: number; dy: number; lift: number }

/** Pillars where a deck stands clear of the ground, but not on the tracks. `rail` is in scene metres. */
export function pillarsOf({ points, lift }: Deck, rail: number[][]): Pillar[] {
  const pillars: Pillar[] = []
  let since = PILLAR_GAP_M
  for (let i = 1; i < lift.length; i++) {
    const [px, py, x, y] = points.slice(2 * i - 2, 2 * i + 2)
    const step = Math.hypot(x - px, y - py)
    since += step
    if (lift[i] <= RAMP_LIFT || since < PILLAR_GAP_M) continue
    if (rail.some((line) => distanceToLine(line, x, y) < TRACK_ROOM_M)) continue
    pillars.push({ x, y, dx: (x - px) / step, dy: (y - py) / step, lift: lift[i] })
    since = 0
  }
  return pillars
}
