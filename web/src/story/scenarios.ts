import type { City, Storm } from "../data/types"

export const JUHI_ONLY = "juhi-only"
const JUHI = "juhi-khalwa"
// The storm whose news report says where the underpass's traffic went.
export const BRIDGE_STORM = "2025-09-08"

/**
 * The storms, followed by one view with only Juhi Khalwa closed. That view is the one the news
 * comparison uses, because the report describes where the underpass's own traffic went.
 */
export function scenarios(city: Pick<City, "storms">): Storm[] {
  const report = city.storms.find((s) => s.id === BRIDGE_STORM)?.reports.find((r) => r.spotId === JUHI)
  if (!report) return city.storms
  return [...city.storms, { id: JUHI_ONLY, title: "Juhi Khalwa closed alone", reports: [report] }]
}
