import { expect, test } from "vitest"
import { FRAMES_JUDGED, Pace } from "./pace"

/** Draws frames this many milliseconds apart and returns every new ratio the pace asks for. */
function draw(pace: Pace, gapMs: number, frames: number, from = 0): number[] {
  const asked: number[] = []
  for (let i = 1; i <= frames; i++) {
    const ratio = pace.frame(from + i * gapMs)
    if (ratio !== null) asked.push(ratio)
  }
  return asked
}

test("a computer that keeps up draws every pixel", () => {
  expect(draw(new Pace(2), 17, 500)).toEqual([])
})

test("a slow computer draws fewer pixels, in steps, but never less than the lowest sharpness", () => {
  const asked = draw(new Pace(1.25), 45, 2000)
  expect(asked[0]).toBeLessThan(1.25)
  expect(asked.every((ratio, i) => i === 0 || ratio < asked[i - 1])).toBe(true)
  expect(asked.at(-1)).toBe(0.75)
  expect(asked.length).toBeLessThan(6)
})

test("one long pause, such as a hidden tab or the start of a storm, changes nothing", () => {
  const pace = new Pace(1)
  draw(pace, 17, FRAMES_JUDGED - 5)
  expect(pace.frame(60_000)).toBeNull()
  expect(draw(pace, 17, FRAMES_JUDGED * 3, 60_000)).toEqual([])
})
