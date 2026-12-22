import { expect, test } from "vitest"
import { MAX_PHOTO_LENGTH } from "./extract"
import { LONGEST_SIDE_PX, fitWithin, saveWithin } from "./photoFile"

test("a large photo is made smaller and keeps its shape", () => {
  expect(fitWithin(4000, 3000)).toEqual([LONGEST_SIDE_PX, LONGEST_SIDE_PX * 0.75])
  expect(fitWithin(3000, 4000)).toEqual([LONGEST_SIDE_PX * 0.75, LONGEST_SIDE_PX])
})

test("a small photo is not made larger, and a thin one never loses a side", () => {
  expect(fitWithin(800, 600)).toEqual([800, 600])
  expect(fitWithin(40000, 3)).toEqual([LONGEST_SIDE_PX, 1])
})

test("a photo with much detail is saved at a lower quality until the reading service takes it", () => {
  const tried: number[] = []
  const save = (sizeAtFullQuality: number) => (quality: number) => {
    tried.push(quality)
    return "x".repeat(Math.round(sizeAtFullQuality * quality))
  }
  expect(saveWithin(save(100_000)).length).toBeLessThan(MAX_PHOTO_LENGTH)
  expect(tried).toHaveLength(1)
  expect(saveWithin(save(450_000)).length).toBeLessThanOrEqual(MAX_PHOTO_LENGTH)
  expect(tried).toEqual([...tried].sort((a, b) => b - a))
  expect(() => saveWithin(save(4_000_000))).toThrow("This photo has too much detail to send. Crop it to one story.")
})
