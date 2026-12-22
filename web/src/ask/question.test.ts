import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import type { City } from "../data/types"
import { scenarios } from "../story/scenarios"
import { BRIDGES, PLACE_NAMES, STORM_NAMES, buildQuestionRequest, namedLanguage, parseQuestion } from "./question"

const nothing = { language: "en", topic: "other", stormId: null, spotId: null, bridgeId: null }

test("the question stays apart from the instructions", () => {
  const request = buildQuestionRequest("जूही खलवा बंद हो तो ट्रैफिक किधर जाता है?")
  expect(request.input).toBe("<question>\nजूही खलवा बंद हो तो ट्रैफिक किधर जाता है?\n</question>")
  expect(request.instructions).toContain("juhi-khalwa: Juhi Khalwa underpass")
  expect(request.instructions).toContain("naya: ")
  expect(request.instructions).not.toContain("किधर जाता है")
})

test("a reply becomes a question the app can answer", () => {
  const reply = '```json\n{"language":"hi","topic":"traffic","storm":"juhi-only","place":"juhi-khalwa","bridge":null}\n```'
  expect(parseQuestion(reply)).toEqual({
    language: "hi",
    topic: "traffic",
    stormId: "juhi-only",
    spotId: "juhi-khalwa",
    bridgeId: null,
  })
})

test("anything the app does not know is dropped", () => {
  const reply = { language: "fr", topic: "poem", storm: "2024-01-01", place: "airport", bridge: "constructor" }
  expect(parseQuestion(JSON.stringify(reply))).toEqual(nothing)
  expect(parseQuestion('{"topic": 5}')).toEqual(nothing)
})

test("a reply that is not JSON is an error", () => {
  expect(() => parseQuestion("I cannot help with that.")).toThrow(SyntaxError)
  expect(() => parseQuestion("null")).toThrow(SyntaxError)
})

const city: City = JSON.parse(readFileSync("public/data/city.json", "utf8"))

test("the model can choose every place and storm in the data, and nothing else", () => {
  const places = city.spots.map((spot) => [spot.id, [spot.nameEn, spot.nameHi, ...spot.aliases].join(", ")])
  expect(PLACE_NAMES).toEqual(Object.fromEntries(places))
  expect(Object.keys(STORM_NAMES).sort()).toEqual(
    scenarios(city)
      .map((storm) => storm.id)
      .sort(),
  )
})

test("every bridge a question can name is in the data", () => {
  const known = new Map(city.bridges.map((bridge) => [bridge.id, bridge.name]))
  expect(Object.keys(BRIDGES).filter((id) => !known.get(id))).toEqual([])
  const reported = city.bridges.filter((bridge) => bridge.reportedAs)
  expect(reported.filter((bridge) => !(bridge.id in BRIDGES))).toEqual([])
})

test("a question can ask for the sheet in the other language", () => {
  expect(namedLanguage("Print the duty sheet in Hindi")).toBe("hi")
  expect(namedLanguage("ड्यूटी शीट हिन्दी में दो")).toBe("hi")
  expect(namedLanguage("ड्यूटी शीट अंग्रेज़ी में दिखाओ")).toBe("en")
  expect(namedLanguage("Print the duty sheet")).toBeNull()
})
