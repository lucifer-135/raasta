// Scores how the model sorts the labelled questions and writes the result for the test page.
// Run from the project folder: node --env-file=.env web/scripts/score-questions.ts
import { readFileSync, writeFileSync } from "node:fs"
import { buildQuestionRequest, parseQuestion, type Question } from "../src/ask/question.ts"
import { isRight } from "../src/ask/score.ts"
import { MODEL_SETTINGS, callService } from "../src/report/extract.ts"
import { TEXTS, askAll, serviceKey } from "./batches.ts"

const TARGET = 0.9 // set before the first run

type Labelled = Question & { text: string }
const root = new URL("../../", import.meta.url)
const labels: Labelled[] = JSON.parse(readFileSync(new URL("data/question_labels.json", root), "utf8"))
const key = serviceKey()

const answers = await askAll(labels, TEXTS, async ({ text }, signal) =>
  parseQuestion(await callService({ ...MODEL_SETTINGS, ...buildQuestionRequest(text) }, key, signal)),
)
const count = (chosen: typeof answers) => ({
  correct: chosen.filter(({ item, reply }) => isRight(reply, item)).length,
  total: chosen.length,
})
for (const { item, reply } of answers) if (!isRight(reply, item)) console.log("missed", item, "| got", reply)

const all = count(answers)
const result = {
  model: MODEL_SETTINGS.model,
  checkedOn: new Date().toISOString().slice(0, 10),
  ...all,
  hindi: count(answers.filter(({ item }) => item.language === "hi")),
  // Questions the app must refuse: about today, the future or something else.
  refused: count(answers.filter(({ item }) => item.topic === "live" || item.topic === "other")),
  target: TARGET,
  passed: all.correct / all.total >= TARGET,
}
writeFileSync(new URL("web/public/data/question_check.json", root), `${JSON.stringify(result, null, 2)}\n`)
console.log(result)
