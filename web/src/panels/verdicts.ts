import { BRIDGES } from "../ask/question"
import type { BridgeResult, City, Repair, StormRuns } from "../data/types"
import { PLANNED_BRIDGE_SPOT } from "../map/bridges"

export type Verdict = {
  model: string
  /** The name the news used for this bridge, or "Not named". */
  news: string
  match: "Match" | "Miss" | "Not reported" | "No finding"
}

/**
 * What the model says about a bridge beside what the news said. The words come from what all four
 * traffic settings agree on. Exact ranks are left out: near-tied bridges swap places when the
 * same run is repeated with more trips.
 */
export function bridgeVerdict({ agreed, gain, rank }: Omit<BridgeResult, "id">, reportedAs: string | null): Verdict {
  let model = "Too close to call"
  if (agreed) model = rank.every((r) => r === 1) ? "Gains the most" : "In the top three"
  else if (gain.every((g) => g < 0)) model = "Loses traffic"
  let match: Verdict["match"] = "No finding"
  if (reportedAs) match = agreed ? "Match" : "Miss"
  else if (agreed) match = "Not reported"
  return { model, news: reportedAs ?? "Not named", match }
}

export type BridgeRow = { id: string; name: string; nameHi: string; verdict: Verdict }

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/**
 * The bridges worth listing, largest gain first: those all four settings agree on and, beside a
 * news report, every bridge the report named, so that misses show too.
 */
export function bridgeRows(city: Pick<City, "bridges" | "spots">, results: BridgeResult[], withNews: boolean): BridgeRow[] {
  const rows: BridgeRow[] = []
  const ordered = [...results].sort((a, b) => mean(b.gain) - mean(a.gain) || mean(a.rank) - mean(b.rank))
  for (const result of ordered) {
    const bridge = city.bridges.find((b) => b.id === result.id)
    if (!bridge) throw new Error(`city.json has no bridge called ${result.id}.`)
    const reportedAs = withNews ? bridge.reportedAs : null
    if (!result.agreed && !reportedAs) continue
    const { name, nameHi } = bridge.name
      ? { name: bridge.name, nameHi: BRIDGES[bridge.id]?.hi ?? bridge.name }
      : describePlace(city, bridge.at)
    // One unnamed road crosses two railway lines, and both crossings get the same description.
    if (!bridge.name && rows.some((row) => row.name === name)) continue
    rows.push({ id: bridge.id, name, nameHi, verdict: bridgeVerdict(result, reportedAs) })
  }
  return rows
}

const DIRECTIONS = [
  ["east", "पूर्व"],
  ["north-east", "उत्तर-पूर्व"],
  ["north", "उत्तर"],
  ["north-west", "उत्तर-पश्चिम"],
  ["west", "पश्चिम"],
  ["south-west", "दक्षिण-पश्चिम"],
  ["south", "दक्षिण"],
  ["south-east", "दक्षिण-पूर्व"],
]

/** OpenStreetMap has no name for some bridges, so they are found from the underpass instead. */
function describePlace(city: Pick<City, "spots">, [east, north]: [number, number]) {
  const underpass = city.spots.find((spot) => spot.id === PLANNED_BRIDGE_SPOT)
  if (!underpass) throw new Error(`city.json has no spot called ${PLANNED_BRIDGE_SPOT}.`)
  const [x, y] = underpass.lines[0]
  const eighth = Math.round(Math.atan2(north - y, east - x) / (Math.PI / 4))
  const km = (Math.hypot(east - x, north - y) / 1000).toFixed(1)
  const [direction, directionHi] = DIRECTIONS[(eighth + 8) % 8]
  return {
    name: `Unnamed bridge ${km} km ${direction} of Juhi Khalwa`,
    nameHi: `जूही खलवा से ${km} किमी ${directionHi} का एक बिना नाम का पुल`,
  }
}

/** The one repair every setting puts first, or null, and the spots that stay too close to call. */
export function repairVerdict(repairs: Repair[]): { first: string | null; undecided: string[] } {
  const first = repairs.find((repair) => repair.agreedFirst)?.spotId ?? null
  return { first, undecided: repairs.map((repair) => repair.spotId).filter((id) => id !== first) }
}

export type TripChange = { dry: number; storm: number; fixed: number | null; sentence: string }

const toTenth = (minutes: number) => Math.round(minutes * 10) / 10

/**
 * Average trip minutes on a dry day, in the storm and after one repair, with a sentence for the
 * change. The sentence subtracts the rounded figures, so that it adds up with those on screen.
 */
export function tripChange(
  runs: Pick<StormRuns, "normal" | "storm" | "fixes">,
  fixedSpotId: string | null,
  cause: "storm" | "closure" = "storm",
): TripChange {
  const dry = toTenth(runs.normal.meanMinutes)
  const storm = toTenth(runs.storm.meanMinutes)
  const added = (storm - dry).toFixed(1)
  const fix = fixedSpotId === null ? undefined : runs.fixes[fixedSpotId]
  const fixed = fix ? toTenth(fix.meanMinutes) : null
  let sentence = `This ${cause} adds about ${added} minutes to the average trip.`
  if (fixed !== null)
    sentence =
      storm === fixed
        ? "The fix changes the average trip by less than 0.1 minutes."
        : `The fix takes back about ${(storm - fixed).toFixed(1)} of the ${added} minutes this ${cause} adds.`
  return { dry, storm, fixed, sentence }
}
