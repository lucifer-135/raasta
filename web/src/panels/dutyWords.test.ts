import { expect, test } from "vitest"
import { DUTY_WORDS } from "./dutyWords"

/** A sentence of the sheet. The ones that take a date or a count get a number in its place. */
const spoken = (words: string | ((...values: never[]) => string)) =>
  typeof words === "string" ? words : (words as (...values: number[]) => string)(1, 2)

test("the Hindi sheet has every sentence of the English one, and no English words in it", () => {
  const { en, hi } = DUTY_WORDS
  expect(Object.keys(hi)).toEqual(Object.keys(en))
  const withLatinLetters = Object.values(hi)
    .map(spoken)
    .filter((text) => /[A-Za-z]/.test(text.replace("© OpenStreetMap", "")))
  expect(withLatinLetters).toEqual([])
})
