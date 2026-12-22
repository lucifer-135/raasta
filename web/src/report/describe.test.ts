import { expect, test } from "vitest"
import { describeWater } from "./describe"

test("depth and date are given in words, and a missing one is said to be missing", () => {
  expect(describeWater({ depthCm: 76, date: "2025-09-08" })).toBe("76 cm of water, 8 September 2025")
  expect(describeWater({ depthCm: null, date: null })).toBe("Depth not stated, date not stated")
})

test("the Hindi duty sheet gets the same facts in Hindi", () => {
  expect(describeWater({ depthCm: 76, date: "2025-09-08" }, "hi")).toBe("76 सेमी पानी, 8 सितंबर 2025")
  expect(describeWater({ depthCm: null, date: null }, "hi")).toBe("गहराई नहीं बताई गई, तारीख नहीं बताई गई")
})
