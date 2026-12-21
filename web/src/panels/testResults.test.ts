import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import type { Check, HindiCheck } from "../data/types"
import { testResults } from "./testResults"

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../public/data/${name}`, import.meta.url), "utf8"))
const checks: Check[] = read("checks.json")
const hindi: HindiCheck = read("hindi_check.json")
const results = testResults(checks, hindi)
const notesOf = (id: string) => results.find((result) => result.id === id)?.notes.join(" ") ?? ""

test("every stored check is listed, with its own wording and outcome", () => {
  expect(results).toHaveLength(checks.length + 1)
  for (const { id, claim, method, target, result, passed } of checks)
    expect(results).toContainEqual(expect.objectContaining({ id, claim, method, target, result, passed }))
})

test("a missed check comes before the passed ones", () => {
  const swapped = checks.map((check) => ({ ...check, passed: check.id !== "jams" }))
  expect(testResults(swapped, hindi).map((result) => result.passed)).toEqual([false, true, true, true, true])
})

test("the bridge check says what missed, what was decided afterwards and what a simple rule finds", () => {
  const notes = notesOf("bridges")
  expect(notes).toContain("A miss was meant to end the project.")
  expect(notes).toContain("the project kept the map and states only the claims that passed")
  expect(notes).toContain("Govindnagar is there in 4 of 4 runs with only Juhi Khalwa closed and in 1 of 4 in the whole storm")
  expect(notes).toContain("ranks it 3rd to 8th with only Juhi Khalwa closed and 19th in the whole storm")
  expect(notes).toContain("nearest to Juhi Khalwa finds 2 of the 3 bridges in the news")
})

test("the jam check says how many places it could compare and where it is weak", () => {
  expect(notesOf("jams")).toContain("12 of the 15 reported jams")
  expect(notesOf("jams")).toContain("With the other 5 alone, 1 of the 4 settings misses the target (p = 0.07).")
})

test("the Hindi score is given with the figures that put it in proportion", () => {
  const { target, result } = results.find(({ id }) => id === "hindi")!
  expect(target).toBe("At least 85% of the fields are right")
  expect(result).toBe("175 of 180 fields are right (97%)")
  expect(notesOf("hindi")).toContain("50 of the 51 places and 20 of the 20 depths")
  expect(notesOf("hindi")).toContain("No sentence gives a full date")
  expect(notesOf("hindi")).toContain("filled in 4 values that the sentence does not state")
  expect(notesOf("hindi")).toContain("Leaving every field empty would score 61%.")
})
