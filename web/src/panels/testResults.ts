import type { Check, HindiCheck } from "../data/types"
import { BRIDGE_STORM, JUHI_ONLY } from "../story/scenarios"

export type TestResult = {
  id: string
  claim: string
  method: string
  target: string
  result: string
  passed: boolean
  /** What a reader needs to know before relying on the result. */
  notes: string[]
}

/** Every check that was run, the missed ones first so that nobody has to look for them. */
export function testResults(checks: Check[], hindi: HindiCheck): TestResult[] {
  const results = [...checks.map((check) => ({ ...pickShown(check), notes: checkNotes(check) })), hindiResult(hindi)]
  return results.sort((a, b) => Number(a.passed) - Number(b.passed))
}

const pickShown = ({ id, claim, method, target, result, passed }: Check) => ({ id, claim, method, target, result, passed })

const STOP_RULE = "This was a stop rule, set before the test ran. A miss was meant to end the project."
const JAMS_IN_THE_NEWS = 15
const JAM_P_TARGET = 0.05

function checkNotes(check: Check): string[] {
  const notes = check.gate ? [STOP_RULE] : []
  switch (check.id) {
    case "junctions":
      return [...notes, "This compares the order of the junctions from busy to quiet, not the number of vehicles."]
    case "first_repair":
      return [...notes, "The other places are too close to call, so the app does not rank them."]
    case "jams":
      return [...notes, ...jamNotes(check.details)]
    case "bridges":
      return bridgeNotes(check.details, [...notes, check.afterResult ?? ""].join(" ").trim())
  }
}

function bridgeNotes(
  { topThree, jhakarkatiRank, namedBridgesFoundByNearestThree }: Extract<Check, { id: "bridges" }>["details"],
  decision: string,
): string[] {
  const timesInTopThree = (bridge: string, scenario = "") => {
    const runs = Object.entries(topThree).filter(([run]) => run.startsWith(scenario))
    return `${runs.filter(([, bridges]) => bridges.includes(bridge)).length} of ${runs.length}`
  }
  const ranks = (scenario: string) => {
    const found = Object.entries(jhakarkatiRank).flatMap(([run, rank]) => (run.startsWith(`${scenario} `) ? [rank] : []))
    const [best, worst] = [Math.min(...found), Math.max(...found)]
    return best === worst ? ordinal(best) : `${ordinal(best)} to ${ordinal(worst)}`
  }
  return [
    `Naya is in the top three in ${timesInTopThree("naya")} runs. ` +
      `Govindnagar is there in ${timesInTopThree("govindnagar", JUHI_ONLY)} runs with only Juhi Khalwa closed and in ` +
      `${timesInTopThree("govindnagar", BRIDGE_STORM)} in the whole storm, where the roads leading to it flooded too. ` +
      "For the whole storm the app says it is too close to call.",
    decision,
    `The news also named Jhakarkati. The model ranks it ${ranks(JUHI_ONLY)} with only Juhi Khalwa closed and ` +
      `${ranks(BRIDGE_STORM)} in the whole storm, so the app shows that bridge as a miss.`,
    `A simple rule does well here: choosing the three bridges nearest to Juhi Khalwa finds ` +
      `${namedBridgesFoundByNearestThree} of the 3 bridges in the news.`,
  ]
}

function jamNotes({ jams, bySetting }: Extract<Check, { id: "jams" }>["details"]): string[] {
  const dryPlaces = Object.values(bySetting).map((setting) => setting.placesWithoutFloodedRoads)
  const misses = dryPlaces.filter(({ auc, p }) => auc <= 0.5 || p >= JAM_P_TARGET)
  const weak = misses.length
    ? `${misses.length} of the ${dryPlaces.length} settings misses the target (p = ${Math.max(...misses.map(({ p }) => p)).toFixed(2)})`
    : `all ${dryPlaces.length} settings still meet the target`
  return [
    `${jams} of the ${JAMS_IN_THE_NEWS} reported jams have a main road close enough to compare.`,
    `${jams - dryPlaces[0].places} of those are beside a flooded road. ` + `With the other ${dryPlaces[0].places} alone, ${weak}.`,
  ]
}

function hindiResult({ model, sentences, correct, total, stated, invented, target, passed }: HindiCheck): TestResult {
  const { place, date, depthCm } = stated
  const percent = (share: number) => `${Math.round(share * 100)}%`
  const neverStated = total - place.total - date.total - depthCm.total
  return {
    id: "hindi",
    claim: "The report reader finds the place, date and depth in Hindi news",
    method: `Let ${model} read ${sentences} sentences from news reports and compare its answers with labels checked by hand`,
    target: `At least ${percent(target)} of the fields are right`,
    result: `${correct} of ${total} fields are right (${percent(correct / total)})`,
    passed,
    notes: [
      `It found ${place.correct} of the ${place.total} places and ${depthCm.correct} of the ${depthCm.total} depths that the ` +
        `sentences state.${date.total === 0 ? " No sentence gives a full date, so reading dates is not tested." : ""}`,
      `It filled in ${invented} values that the sentence does not state. The app asks you to check every value before it is added.`,
      `These sentences leave most fields unstated. Leaving every field empty would score ${percent(neverStated / total)}.`,
      "A place counts as right when the answer contains the label or the label contains the answer.",
    ],
  }
}

function ordinal(n: number): string {
  const ending = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" }
  return `${n}${ending[new Intl.PluralRules("en", { type: "ordinal" }).select(n)]}`
}
