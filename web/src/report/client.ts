import type { Question } from "../ask/question"
import type { ReportFields } from "./extract"

const UNAVAILABLE = "The reading service is not available."

/** The place, date and depth in a report. */
export const readReport = async (report: string) => (await send({ report })) as ReportFields

/** The text in a photo of a report, as a data URL. Empty if the photo has none. */
export const readPhoto = async (photo: string) => ((await send({ photo })) as { text: string }).text

/** What a question is about. */
export const readQuestion = async (question: string) => (await send({ question })) as Question

/** Asks the server function. Every failure is an Error with a sentence fit to show. */
async function send(body: { report: string } | { photo: string } | { question: string }): Promise<object> {
  const response = await fetch(`${import.meta.env.BASE_URL}api/extract`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("The reading service cannot be reached.")
  })
  // A server without the function answers with a web page instead of JSON.
  const answer: unknown = await response.json().catch(() => null)
  if (typeof answer !== "object" || answer === null) throw new Error(UNAVAILABLE)
  if (!response.ok) throw new Error("error" in answer && typeof answer.error === "string" ? answer.error : UNAVAILABLE)
  return answer
}
