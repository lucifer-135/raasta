import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import type { Check, HindiCheck, TestData } from "../data/types"
import { testResults } from "./testResults"

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../public/data/${name}`, import.meta.url), "utf8"))
const checks: Check[] = read("checks.json")
const hindi: HindiCheck = read("hindi_check.json")
const data: TestData = {
  checks,
  hindi,
  photos: { ...hindi, correct: 160, stated: { ...hindi.stated, place: { correct: 30, total: 51 } }, invented: 3 },
  pages: { ...hindi, correct: 120, stated: { ...hindi.stated, place: { correct: 7, total: 51 } }, passed: false },
  questions: read("question_check.json"),
}
const results = testResults(data)
const notesOf = (id: string) => results.find((result) => result.id === id)?.notes.join(" ") ?? ""

test("every stored check is listed, with its own wording and outcome", () => {
  expect(results).toHaveLength(checks.length + 4)
  for (const { id, claim, method, target, result, passed } of checks)
    expect(results).toContainEqual(expect.objectContaining({ id, claim, method, target, result, passed }))
})

test("a missed check comes before the passed ones", () => {
  const swapped = checks.map((check) => ({ ...check, passed: check.id !== "jams" }))
  const passed = testResults({ ...data, checks: swapped }).map((result) => result.passed)
  expect(passed).toEqual([false, false, true, true, true, true, true, true])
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

test("the photo score says that the pictures are not real photos and what a whole page does", () => {
  const { method, target, result } = results.find(({ id }) => id === "photos")!
  expect(method).toContain("60 made-up newspaper pages")
  expect(target).toBe("At least 85% of the fields are right")
  expect(result).toBe("160 of 180 fields are right (89%)")
  expect(notesOf("photos")).toContain("30 of the 51 places")
  expect(notesOf("photos")).toContain("The other places were misread or missed")
  expect(notesOf("photos")).toContain("Leaving every field empty would score 61%.")
  expect(notesOf("photos")).toContain("No real phone photo is in this test.")
})

test("photos of a whole page are a check of their own, and it was missed", () => {
  const { target, result, passed } = results.find(({ id }) => id === "pages")!
  expect(target).toBe("At least 85% of the fields are right")
  expect(result).toBe("120 of 180 fields are right (67%)")
  expect(passed).toBe(false)
  expect(notesOf("pages")).toContain("7 of the 51 places")
  expect(notesOf("pages")).toContain("asks for one story in each photo")
  expect(notesOf("pages")).toContain("Leaving every field empty would score 61%.")
})

test("the question score says who wrote the questions and that Raasta refuses what it cannot answer", () => {
  const { target, result, passed } = results.find(({ id }) => id === "questions")!
  expect(target).toBe("At least 90% of the questions are understood")
  expect(result).toBe("45 of 50 questions are understood (90%)")
  expect(passed).toBe(true)
  expect(notesOf("questions")).toContain("26 of the 28 Hindi questions")
  expect(notesOf("questions")).toContain("all 12 questions that Raasta must not answer")
  expect(notesOf("questions")).toContain("written for this app")
  expect(notesOf("questions")).toContain("For questions about traffic and trips, the place is not compared")
})
