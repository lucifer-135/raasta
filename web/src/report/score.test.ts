import { expect, test } from "vitest"
import { compareFields, summarise } from "./score"

const label = { place: ["वीआईपी रोड", "भैरोघाट"], date: null, depthCm: 122 }

test("a place counts when it matches any accepted name, with extra words or without", () => {
  const place = (value: string | null) => compareFields({ place: value, date: null, depthCm: 122 }, label).place
  expect(place("वीआईपी रोड")).toBe("correct")
  expect(place("भैरोघाट चौराहे")).toBe("correct")
  expect(place("जीटी रोड")).toBe("wrong")
  expect(place(null)).toBe("wrong")
})

test("one letter of a name is not the name", () => {
  expect(compareFields({ place: "रो", date: null, depthCm: null }, label).place).toBe("wrong")
})

test("a field the report does not state must stay empty", () => {
  const nothing = { place: null, date: null, depthCm: null }
  expect(compareFields(nothing, nothing)).toEqual({ place: "correct", date: "correct", depthCm: "correct" })
  const invented = compareFields({ place: "पनकी", date: "2025-01-01", depthCm: 30 }, nothing)
  expect(invented).toEqual({ place: "invented", date: "invented", depthCm: "invented" })
})

test("the summary keeps fields that were stated apart from fields that were empty", () => {
  const answers = [
    { label, fields: { place: "वीआईपी रोड", date: null, depthCm: 30 } },
    { label: { place: null, date: null, depthCm: null }, fields: { place: "पनकी", date: null, depthCm: null } },
  ]
  expect(summarise(answers)).toEqual({
    sentences: 2,
    correct: 4,
    total: 6,
    stated: { place: { correct: 1, total: 1 }, date: { correct: 0, total: 0 }, depthCm: { correct: 0, total: 1 } },
    invented: 1,
  })
})
