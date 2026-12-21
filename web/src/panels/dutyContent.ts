import type { City, Spot, StormRuns } from "../data/types"
import type { ReportFields } from "../report/extract"
import { BRIDGE_STORM } from "../story/scenarios"
import { bridgeRows, repairVerdict } from "./verdicts"

type SheetSpot = Pick<Spot, "nameEn" | "nameHi" | "stormCount">

export type DutySheetData = {
  pumpFirst: SheetSpot | null
  pumpNext: SheetSpot[]
  staffBridges: { name: string; reason: string }[]
  added: ReportFields[]
  sources: { storm: string; url: string }[]
}

const MOST_NEXT = 8

const forSheet = ({ nameEn, nameHi, stormCount }: Spot): SheetSpot => ({ nameEn, nameHi, stormCount })

/** What to do in the next storm like this one. Only `pumpFirst` and the gaining bridges come from the model. */
export function buildDutySheet(
  city: Pick<City, "spots" | "bridges" | "storms">,
  runs: Pick<StormRuns, "repairs" | "bridges">,
  added: ReportFields[],
): DutySheetData {
  const firstId = repairVerdict(runs.repairs).first
  const first = city.spots.find((spot) => spot.id === firstId)
  const links = city.storms.flatMap(({ title, reports }) => reports.map((report) => [report.sourceUrl, title] as const))
  return {
    pumpFirst: first ? forSheet(first) : null,
    pumpNext: mostOftenFlooded(city.spots.filter((spot) => spot.id !== firstId)),
    staffBridges: staffBridges(city, runs),
    added,
    sources: [...new Map(links)].map(([url, storm]) => ({ storm, url })),
  }
}

function mostOftenFlooded(spots: Spot[]): DutySheetData["pumpNext"] {
  const ordered = [...spots].sort((a, b) => b.stormCount - a.stormCount || a.nameEn.localeCompare(b.nameEn))
  // Nothing separates spots with the same count, so a group that does not fit whole is left out.
  const firstLeftOut = ordered[MOST_NEXT]?.stormCount ?? 0
  return ordered
    .filter((spot, i) => i < MOST_NEXT && spot.stormCount > firstLeftOut)
    .map(forSheet)
}

function staffBridges(city: Pick<City, "spots" | "bridges" | "storms">, runs: Pick<StormRuns, "bridges">) {
  const reportedOn = city.storms.find((storm) => storm.id === BRIDGE_STORM)?.title
  return bridgeRows(city, runs.bridges, true).map(({ name, verdict }) => {
    const reasons = []
    if (verdict.match !== "Miss") reasons.push("Gains traffic in all four traffic settings")
    if (verdict.match !== "Not reported") reasons.push(`Reported jammed on ${reportedOn}`)
    return { name, reason: reasons.join(". ") }
  })
}
