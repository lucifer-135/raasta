import { expect, test } from "vitest"
import { Blend } from "./blend"

test("a new target starts from the values on screen", () => {
  const b = new Blend(new Float32Array([0]), 1000)
  b.retarget(new Float32Array([10]), 0)
  const halfway = b.at(500)[0]
  b.retarget(new Float32Array([0]), 500)
  expect(b.at(500)[0]).toBeCloseTo(halfway)
  expect(b.at(1500)[0]).toBe(0)
})

test("a duration of 0 jumps to the target", () => {
  const b = new Blend(new Float32Array([0]), 0)
  b.retarget(new Float32Array([5]), 100)
  expect(b.at(100)[0]).toBe(5)
  expect(b.done(100)).toBe(true)
})

test("jump shows the new values at once, even with a duration", () => {
  const b = new Blend(new Float32Array([0]), 1000)
  b.jump(new Float32Array([7]))
  expect(b.at(0)[0]).toBe(7)
  expect(b.done(0)).toBe(true)
})

test("a target of another length is refused", () => {
  const b = new Blend(new Float32Array([0, 0]), 1000)
  expect(() => b.retarget(new Float32Array([1]), 0)).toThrow(/2 values/)
})
