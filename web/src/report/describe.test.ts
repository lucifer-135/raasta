import { expect, test } from "vitest"
import { describeWater } from "./describe"

test("depth and date are given in words, and a missing one is said to be missing", () => {
  expect(describeWater({ depthCm: 76, date: "2025-09-08" })).toBe("76 cm of water, 8 September 2025")
  expect(describeWater({ depthCm: null, date: null })).toBe("Depth not stated, date not stated")
})
