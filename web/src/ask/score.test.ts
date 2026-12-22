import { expect, test } from "vitest"
import type { Question } from "./question"
import { isRight } from "./score"

const label: Question = { language: "hi", topic: "place", stormId: null, spotId: "panki", bridgeId: null }

test("a question is read right when every part that shapes the answer is right", () => {
  expect(isRight({ ...label }, label)).toBe(true)
  expect(isRight({ ...label, topic: "live" }, label)).toBe(false)
  expect(isRight({ ...label, language: "en" }, label)).toBe(false)
  expect(isRight({ ...label, stormId: "2025-07-05" }, label)).toBe(false)
  expect(isRight({ ...label, spotId: "kakadeo" }, label)).toBe(false)
  expect(isRight(null, label)).toBe(false)
})

test("a part the answer does not use is not counted", () => {
  const traffic: Question = { ...label, topic: "traffic", stormId: "juhi-only", spotId: null }
  expect(isRight({ ...traffic, spotId: "juhi-khalwa" }, traffic)).toBe(true)
  const live: Question = { ...label, topic: "live" }
  expect(isRight({ ...live, stormId: "2025-07-05" }, live)).toBe(true)
  expect(isRight({ ...live, spotId: null }, live)).toBe(false)
  const other: Question = { ...label, topic: "other", spotId: null }
  expect(isRight({ ...other, spotId: "panki", bridgeId: "naya" }, other)).toBe(true)
})
