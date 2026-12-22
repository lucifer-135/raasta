import type { City, Spot, StormRuns } from "../data/types"
import type { ReportFields } from "../report/extract"
import { BRIDGE_STORM } from "../story/scenarios"
import { bridgeRows, repairVerdict } from "./verdicts"

type SheetSpot = Pick<Spot, "nameEn" | "nameHi" | "stormCount">

export type DutySheetData = {
  pumpFirst: SheetSpot | null
  pumpNext: SheetSpot[]
  staffBridges: { name: string; nameHi: string; gainsTraffic: boolean; reportedJammed: boolean }[]
  added: ReportFields[]
  sources: { stormId: string; url: string }[]
}

const MOST_NEXT = 8

const forSheet = ({ nameEn, nameHi, stormCount }: Spot): SheetSpot => ({ nameEn, nameHi, stormCount })

/** What to do in the next storm like this one. Only `pumpFirst` and the gaining bridges come from the model. */
export function buildDutySheet(
  city: Pick<City, "spots" | "bridges" | "storms">,
  runs: Pick<StormRuns, "stormId" | "repairs" | "bridges">,
  added: ReportFields[],
): DutySheetData {
  const firstId = repairVerdict(runs.repairs).first
  const first = city.spots.find((spot) => spot.id === firstId)
  const links = city.storms.flatMap(({ id, reports }) => reports.map((report) => [report.sourceUrl, id] as const))
  return {
    pumpFirst: first ? forSheet(first) : null,
    pumpNext: mostOftenFlooded(city.spots.filter((spot) => spot.id !== firstId)),
    staffBridges: staffBridges(city, runs),
    added,
    sources: [...new Map(links)].map(([url, stormId]) => ({ stormId, url })),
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

// The news named its bridges in one storm. In another, the model can find less traffic there.
const staffBridges = (city: Pick<City, "spots" | "bridges">, { stormId, bridges }: Pick<StormRuns, "stormId" | "bridges">) =>
  bridgeRows(city, bridges, stormId === BRIDGE_STORM).map(({ name, nameHi, verdict }) => ({
    name,
    nameHi,
    gainsTraffic: verdict.match !== "Miss",
    reportedJammed: verdict.match !== "Not reported",
  }))
