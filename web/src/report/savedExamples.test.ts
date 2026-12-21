import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import type { City } from "../data/types"
import { matchSpot, parseReply } from "./extract"
import { savedExamples } from "./savedExamples"

const city = JSON.parse(readFileSync("public/data/city.json", "utf8")) as City

test.each(savedExamples)("the saved answer for '$title' says only what the report says", ({ report, fields }) => {
  const reply = { place: fields.place, date: fields.date, depth_value: null, depth_unit: null }
  expect(parseReply(JSON.stringify(reply), report)).toMatchObject({ place: fields.place, date: fields.date })
})

test("one example is a place that has to be put on the map by hand", () => {
  expect(savedExamples.map(({ fields }) => matchSpot(fields.place ?? "", city.spots))).toEqual(["juhi-khalwa", "vip-road", null])
})
