import type { ReportFields } from "./extract"

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

export function describeWater({ depthCm, date }: Pick<ReportFields, "depthCm" | "date">): string {
  const depth = depthCm === null ? "Depth not stated" : `${depthCm} cm of water`
  return `${depth}, ${date === null ? "date not stated" : DAY.format(new Date(date))}`
}
