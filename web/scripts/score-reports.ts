// Scores the report reader on the labelled news sentences and writes the result for the test page.
// Run from the project folder: node --env-file=.env web/scripts/score-reports.ts
// With "photos" or "pages" at the end it reads the same sentences from the pictures of photos/make-photos.ts
// instead: held close to the story, or showing the whole page.
import { readFileSync, writeFileSync } from "node:fs"
import { MODEL_SETTINGS, askModel, askPhotoText, type ReportFields } from "../src/report/extract.ts"
import { summarise, compareFields, type Label } from "../src/report/score.ts"
import { PICTURES, TEXTS, askAll, serviceKey } from "./batches.ts"

const TARGET = 0.85
const NOTHING: ReportFields = { place: null, date: null, depthCm: null }

type Labelled = Label & { id: string; sourceUrl: string }
const root = new URL("../../", import.meta.url)
const readJson = <T>(path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8")) as T

const SOURCES = {
  text: { result: "hindi_check.json", picture: null },
  photos: { result: "photo_check.json", picture: (id: string) => `${id}.jpg` },
  pages: { result: "page_check.json", picture: (id: string) => `${id}-page.jpg` },
}
const name = process.argv[2] ?? "text"
if (!(name in SOURCES)) throw new Error(`Choose one of ${Object.keys(SOURCES).join(", ")}, not ${name}.`)
const { result: resultFile, picture } = SOURCES[name as keyof typeof SOURCES]

const key = serviceKey()
const labels = readJson<Labelled[]>("data/hindi_labels.json")
// The sentences are news text, so they and their pictures stay on this computer and are not committed.
const sentences = new Map(readJson<{ id: string; text: string }[]>("data/raw/hindi_test.json").map((s) => [s.id, s.text]))

async function sentenceText(id: string, signal: AbortSignal): Promise<string> {
  if (picture) {
    const photo = readFileSync(new URL(`data/raw/photos/${picture(id)}`, root)).toString("base64")
    return askPhotoText(`data:image/jpeg;base64,${photo}`, key, signal)
  }
  const text = sentences.get(id)
  if (!text) throw new Error(`data/raw/hindi_test.json has no sentence ${id}.`)
  return text
}

const read = await askAll(labels, picture ? PICTURES : TEXTS, async ({ id }, signal) => {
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
writeFileSync(new URL(`web/public/data/${resultFile}`, root), `${JSON.stringify(result, null, 2)}\n`)
console.log(result, `${(share * 100).toFixed(1)}% of fields correct`)
