import { expect, test } from "vitest"
import { LONGEST_SIDE_PX, fitWithin } from "./photoFile"

test("a large photo is made smaller and keeps its shape", () => {
  expect(fitWithin(4000, 3000)).toEqual([LONGEST_SIDE_PX, LONGEST_SIDE_PX * 0.75])
  expect(fitWithin(3000, 4000)).toEqual([LONGEST_SIDE_PX * 0.75, LONGEST_SIDE_PX])
})

test("a small photo is not made larger, and a thin one never loses a side", () => {
  expect(fitWithin(800, 600)).toEqual([800, 600])
  expect(fitWithin(40000, 3)).toEqual([LONGEST_SIDE_PX, 1])
})
