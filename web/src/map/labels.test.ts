import { expect, test } from "vitest"
import { arrange, type Plate } from "./labels"

const plate = (x: number, y: number, rank: number): Plate => ({ x, y, width: 100, height: 24, post: 32, rank })
const boxes = (plates: Plate[], posts: (number | null)[]) =>
  plates.flatMap((p, i) => (posts[i] === null ? [] : [{ x: p.x, top: p.y - posts[i]! - p.height, height: p.height }]))

test("labels that are apart keep their own height", () => {
  expect(arrange([plate(0, 0, 1), plate(300, 0, 2)])).toEqual([32, 32])
})

test("of two labels in one place the more important one stays and the other moves up", () => {
  const plates = [plate(0, 0, 2), plate(20, 0, 1)]
  const posts = arrange(plates)
  expect(posts[1]).toBe(32)
  expect(posts[0]).toBeGreaterThanOrEqual(32 + 24)
})

test("a label with no room near its place is left out", () => {
  const plates = Array.from({ length: 9 }, (_, i) => plate(i, 0, i))
  const posts = arrange(plates)
  expect(posts[0]).toBe(32)
  expect(posts.filter((post) => post === null).length).toBeGreaterThan(0)
  const shown = boxes(plates, posts)
  shown.forEach((a, i) => shown.slice(i + 1).forEach((b) => expect(Math.abs(a.top - b.top)).toBeGreaterThanOrEqual(24)))
})
