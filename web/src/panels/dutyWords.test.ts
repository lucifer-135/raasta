import { expect, test } from "vitest"
import { DUTY_WORDS } from "./dutyWords"

test("the Hindi sheet has every sentence of the English one, and no English words in it", () => {
  const { en, hi } = DUTY_WORDS
  expect(Object.keys(hi)).toEqual(Object.keys(en))
  const said = Object.entries(hi).map(([key, words]) => (typeof words === "function" ? String((words as (a: string, b: string) => string)("1", "2")) : words).concat(` (${key})`))
  const english = said.filter((text) => /[A-Za-z]/.test(text.replace("© OpenStreetMap", "").replace(/ \(\w+\)$/, "")))
  expect(english).toEqual([])
})
