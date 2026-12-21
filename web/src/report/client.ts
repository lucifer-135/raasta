import type { ReportFields } from "./extract"

const UNAVAILABLE = "The reading service is not available."

/** Sends a report to the server function. Every failure is an Error with a sentence fit to show. */
export async function readReport(report: string): Promise<ReportFields> {
  const response = await fetch(`${import.meta.env.BASE_URL}api/extract`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ report }),
  }).catch(() => {
    throw new Error("The reading service cannot be reached.")
  })
  // A server without the function answers with a web page instead of JSON.
  const answer: unknown = await response.json().catch(() => null)
  if (typeof answer !== "object" || answer === null) throw new Error(UNAVAILABLE)
  if (!response.ok) throw new Error("error" in answer && typeof answer.error === "string" ? answer.error : UNAVAILABLE)
  return answer as ReportFields
}
