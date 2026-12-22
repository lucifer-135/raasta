import { expect, test } from "vitest"
import { FLASH_SECONDS, flashAt } from "./night"

const samples = Array.from({ length: 400 }, (_, i) => (i / 100))

test("lightning is over after a moment, so a storm does not keep flashing", () => {
  expect(flashAt(-1)).toBe(0)
  expect(Math.max(...samples.map(flashAt))).toBeGreaterThan(0.8)
  expect(samples.filter((s) => s >= FLASH_SECONDS).every((s) => flashAt(s) === 0)).toBe(true)
})

test("it brightens at most twice, below the three flashes a second that can harm", () => {
  const values = samples.map(flashAt)
  const peaks = values.filter((value, i) => i > 0 && value > values[i - 1] && value >= (values[i + 1] ?? 0) && value > 0.1)
  expect(peaks.length).toBeLessThanOrEqual(2)
})
