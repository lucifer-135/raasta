// Node runs this file directly for the scoring script, so its import needs the ".ts" ending.
import { fold, type ReportFields } from "./extract.ts"

/** The correct fields of one test sentence. Any of the listed places is right. */
export type Label = { place: string[] | null; date: string | null; depthCm: number | null }
type Field = keyof ReportFields
type Outcome = "correct" | "wrong" | "invented"

const FIELDS: Field[] = ["place", "date", "depthCm"]
const SHORTEST_NAME = 3 // letters, so that a stray syllable does not pass for a place

export function compareFields(fields: ReportFields, label: Label): Record<Field, Outcome> {
  const outcome = (given: unknown, wanted: unknown, isRight: boolean): Outcome => {
    if (wanted === null) return given === null ? "correct" : "invented"
    return isRight ? "correct" : "wrong"
  }
  const isPlace = fields.place !== null && (label.place ?? []).some((name) => samePlace(fields.place ?? "", name))
  return {
    place: outcome(fields.place, label.place, isPlace),
    date: outcome(fields.date, label.date, fields.date === label.date),
    depthCm: outcome(fields.depthCm, label.depthCm, fields.depthCm === label.depthCm),
  }
}

function samePlace(given: string, name: string): boolean {
  const [a, b] = [fold(given), fold(name)]
  return a.length >= SHORTEST_NAME && (a.includes(b) || b.includes(a))
}

/** Counts over all sentences. Stated fields are counted apart, because leaving a field empty is easy. */
export function summarise(answers: { label: Label; fields: ReportFields }[]) {
  const stated = { place: { correct: 0, total: 0 }, date: { correct: 0, total: 0 }, depthCm: { correct: 0, total: 0 } }
  let correct = 0
  let invented = 0
  for (const { label, fields } of answers) {
    const outcomes = compareFields(fields, label)
    for (const field of FIELDS) {
      if (outcomes[field] === "correct") correct++
      if (outcomes[field] === "invented") invented++
      if (label[field] === null) continue
      stated[field].total++
      if (outcomes[field] === "correct") stated[field].correct++
    }
  }
  return { sentences: answers.length, correct, total: answers.length * FIELDS.length, stated, invented }
}
