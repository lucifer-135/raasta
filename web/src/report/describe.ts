import type { Language } from "../ask/question"
import { dayInWords } from "../story/dates"
import type { ReportFields } from "./extract"

export function describeWater(
  { depthCm, date }: Pick<ReportFields, "depthCm" | "date">,
  language: Language = "en",
): string {
  if (language === "hi") {
    const depth = depthCm === null ? "गहराई नहीं बताई गई" : `${depthCm} सेमी पानी`
    return `${depth}, ${date === null ? "तारीख नहीं बताई गई" : dayInWords(date, "hi")}`
  }
  const depth = depthCm === null ? "Depth not stated" : `${depthCm} cm of water`
  return `${depth}, ${date === null ? "date not stated" : dayInWords(date, "en")}`
}
