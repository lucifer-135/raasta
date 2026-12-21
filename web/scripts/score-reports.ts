// Scores the report reader on the labelled news sentences and writes the result for the test page.
// Run from the project folder: node --env-file=.env web/scripts/score-reports.ts
import { readFileSync, writeFileSync } from "node:fs"
import { ServiceError, askModel, buildRequest, type ReportFields } from "../src/report/extract.ts"
import { summarise, compareFields, type Label } from "../src/report/score.ts"

const TARGET = 0.85
// The service allows 25 requests a minute for one key. Five every 15 seconds stays below that.
const AT_ONCE = 5
const BATCH_MS = 15_000
const ATTEMPTS = 3
const TIMEOUT_MS = 30_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Labelled = Label & { id: string; sourceUrl: string }
const root = new URL("../../", import.meta.url)
const readJson = <T>(path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8")) as T

const key = process.env.ADAPTION_API_KEY
if (!key) throw new Error("Put ADAPTION_API_KEY in the .env file first.")
const labels = readJson<Labelled[]>("data/hindi_labels.json")
// The sentences are news text, so they stay on this computer and are not committed.
const sentences = new Map(readJson<{ id: string; text: string }[]>("data/raw/hindi_test.json").map((s) => [s.id, s.text]))

async function readSentence({ id }: Labelled): Promise<ReportFields> {
  const text = sentences.get(id)
  if (!text) throw new Error(`data/raw/hindi_test.json has no sentence ${id}.`)
  for (let attempt = 1; ; attempt++) {
    try {
      return await askModel(text, key!, AbortSignal.timeout(TIMEOUT_MS))
    } catch (error) {
      // A reply that is not JSON is the model's mistake and scores as empty. Anything else is the
      // service failing, which says nothing about the model, so it is tried again and then stops the run.
      if (error instanceof SyntaxError) return { place: null, date: null, depthCm: null }
      if (attempt === ATTEMPTS) throw error
      await wait(error instanceof ServiceError && error.status === 429 ? 60_000 : 1000 * attempt)
    }
  }
}

const answers: { label: Labelled; fields: ReportFields }[] = []
for (let i = 0; i < labels.length; i += AT_ONCE) {
  const batch = labels.slice(i, i + AT_ONCE)
  const pause = wait(BATCH_MS)
  const fields = await Promise.all(batch.map(readSentence))
  batch.forEach((label, k) => answers.push({ label, fields: fields[k] }))
  console.log(`${answers.length} of ${labels.length} read`)
  if (answers.length < labels.length) await pause
}

for (const { label, fields } of answers) {
  const missed = Object.entries(compareFields(fields, label)).filter(([, outcome]) => outcome !== "correct")
  for (const [field, outcome] of missed)
    console.log(label.id, field, outcome, "| wanted", label[field as keyof Label], "| got", fields[field as keyof Label])
}
const summary = summarise(answers)
const share = summary.correct / summary.total
const result = {
  model: buildRequest("").model,
  checkedOn: new Date().toISOString().slice(0, 10),
  ...summary,
  target: TARGET,
  passed: share >= TARGET,
}
writeFileSync(new URL("web/public/data/hindi_check.json", root), `${JSON.stringify(result, null, 2)}\n`)
console.log(result, `${(share * 100).toFixed(1)}% of fields correct`)
