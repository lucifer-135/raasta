// Scores the report reader on the labelled news sentences and writes the result for the test page.
// Run from the project folder: node --env-file=.env web/scripts/score-reports.ts
// With "photos" at the end it reads the same sentences from the pictures of make-photos.ts instead.
import { readFileSync, writeFileSync } from "node:fs"
import { MODEL_SETTINGS, askModel, askPhotoText, type ReportFields } from "../src/report/extract.ts"
import { summarise, compareFields, type Label } from "../src/report/score.ts"
import { askAll, serviceKey } from "./batches.ts"

const TARGET = 0.85
const NOTHING: ReportFields = { place: null, date: null, depthCm: null }

type Labelled = Label & { id: string; sourceUrl: string }
const root = new URL("../../", import.meta.url)
const readJson = <T>(path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8")) as T

const fromPhotos = process.argv[2] === "photos"
const key = serviceKey()
const labels = readJson<Labelled[]>("data/hindi_labels.json")
// The sentences are news text, so they and their pictures stay on this computer and are not committed.
const sentences = new Map(readJson<{ id: string; text: string }[]>("data/raw/hindi_test.json").map((s) => [s.id, s.text]))

async function sentenceText(id: string, signal: AbortSignal): Promise<string> {
  if (fromPhotos) {
    const photo = readFileSync(new URL(`data/raw/photos/${id}.jpg`, root)).toString("base64")
    return askPhotoText(`data:image/jpeg;base64,${photo}`, key, signal)
  }
  const text = sentences.get(id)
  if (!text) throw new Error(`data/raw/hindi_test.json has no sentence ${id}.`)
  return text
}

const read = await askAll(labels, fromPhotos ? 2 : 1, async ({ id }, signal) => {
  const text = await sentenceText(id, signal)
  return text ? askModel(text, key, signal) : NOTHING
})
const answers = read.map(({ item, reply }) => ({ label: item, fields: reply ?? NOTHING }))

for (const { label, fields } of answers) {
  const missed = Object.entries(compareFields(fields, label)).filter(([, outcome]) => outcome !== "correct")
  for (const [field, outcome] of missed)
    console.log(label.id, field, outcome, "| wanted", label[field as keyof Label], "| got", fields[field as keyof Label])
}
const summary = summarise(answers)
const share = summary.correct / summary.total
const result = {
  model: MODEL_SETTINGS.model,
  checkedOn: new Date().toISOString().slice(0, 10),
  ...summary,
  target: TARGET,
  passed: share >= TARGET,
}
const file = fromPhotos ? "photo_check.json" : "hindi_check.json"
writeFileSync(new URL(`web/public/data/${file}`, root), `${JSON.stringify(result, null, 2)}\n`)
console.log(result, `${(share * 100).toFixed(1)}% of fields correct`)
