import { loadChecks, loadRuns } from "../data/load"
import type { City, Spot, Storm } from "../data/types"
import { PLANNED_BRIDGE_SPOT } from "../map/bridges"
import { middlePoint } from "../map/geometry"
import { testResults } from "../panels/testResults"
import { bridgeRows, bridgeVerdict, repairVerdict, tripChange, type BridgeRow } from "../panels/verdicts"
import { dayInWords } from "../story/dates"
import { BRIDGE_STORM, JUHI_ONLY, scenarios } from "../story/scenarios"
import type { Story } from "../story/story"
import { BRIDGES, type Language, type Question } from "./question"

export type Answer = {
  language: Language
  text: string
  /** The storm to play with the answer, or null to leave the map as it is. */
  stormId: string | null
  view: Extract<Story["view"], "map" | "duty" | "tests"> | null
  /** A point for the map to move to, in pipeline metres. */
  at: [number, number] | null
}

type Data = { runs: typeof loadRuns; checks: typeof loadChecks }
type Pair = Record<Language, string>

/**
 * Answers from the stored results only. The model chose the topic and the ids, and every sentence
 * and figure below comes from the app, so an answer cannot say more than the panel does.
 */
export async function answerTo(
  question: Question,
  city: City,
  shownStormId: string,
  data: Data = { runs: loadRuns, checks: loadChecks },
): Promise<Answer> {
  const { language, topic, spotId, bridgeId } = question
  // "Where does Juhi Khalwa's traffic go?" is about that closure, whichever storm is on screen.
  const aboutUnderpass = spotId === PLANNED_BRIDGE_SPOT && (topic === "traffic" || topic === "bridge" || topic === "trip")
  const stormId = question.stormId ?? (aboutUnderpass ? JUHI_ONLY : shownStormId)
  const answer = (text: Pair, rest: Partial<Answer> = {}): Answer => ({
    language,
    text: text[language],
    stormId: null,
    view: null,
    at: null,
    ...rest,
  })
  const spot = city.spots.find((s) => s.id === spotId)
  const asked = city.storms.find((storm) => storm.id === question.stormId)
  const noOwnResult = spot && spot.id !== PLANNED_BRIDGE_SPOT ? noSingleClosure(spot) : null

  switch (topic) {
    case "traffic":
      return answer(after(noOwnResult, await trafficText(city, stormId, data)), { stormId, view: "map" })
    case "bridge": {
      const bridge = city.bridges.find((b) => b.id === bridgeId)
      if (!bridge) return answer(after(noOwnResult, await trafficText(city, stormId, data)), { stormId, view: "map" })
      return answer(await bridgeText(city, stormId, bridge.id, data), { stormId, view: "map", at: bridge.at })
    }
    case "trip":
      return answer(after(noOwnResult, await tripText(stormId, data)), { stormId, view: "map" })
    case "repair": {
      const whole = stormId === JUHI_ONLY ? BRIDGE_STORM : stormId
      const { text, first } = await repairText(city, whole, data)
      return answer(text, { stormId: whole, view: "map", at: first && middlePoint(first.lines) })
    }
    case "place": {
      if (!spot && asked) return answer(reportedText(city, asked), { stormId: asked.id, view: "map" })
      if (!spot) return answer(unknownPlace(city))
      const storm = stormWith(city, spot, stormId)
      const text = placeText(city, spot, storm)
      const missing = question.stormId && question.stormId !== storm.id ? notNamed(spot, question.stormId) : null
      return answer(after(missing, text), { stormId: storm.id, view: "map", at: middlePoint(spot.lines) })
    }
    case "tests": {
      const results = testResults(await data.checks())
      const passed = results.filter((result) => result.passed).length
      return answer(testsText(passed, results.length), { view: "tests" })
    }
    case "duty": {
      const whole = stormId === JUHI_ONLY ? BRIDGE_STORM : stormId
      const { en, hi } = stormName(whole)
      return answer(
        { en: `The duty sheet for a storm like ${en} is open.`, hi: `${hi} जैसी बारिश के लिए ड्यूटी शीट खुली है।` },
        { stormId: whole, view: "duty" },
      )
    }
    case "live": {
      const live = liveText(spot)
      // "Which roads were flooded on 4 August" is often sorted here, although it is about a storm the app knows.
      if (spot || !asked) return answer(live)
      const reported = reportedText(city, asked)
      return answer(after(live, reported), { stormId: asked.id, view: "map" })
    }
    case "other":
      return answer({
        en: "Raasta cannot answer that. Ask where traffic goes, how often a place flooded, how much longer trips take or what to fix first.",
        hi: "रास्ता इसका जवाब नहीं दे सकता। पूछें कि ट्रैफिक किधर जाता है, किसी जगह कितनी बार पानी भरा, सफर कितना लंबा होता है या सबसे पहले क्या ठीक करना चाहिए।",
      })
  }
}

const after = (first: Pair | null, then: Pair): Pair =>
  first ? { en: `${first.en} ${then.en}`, hi: `${first.hi} ${then.hi}` } : then

const stormName = (stormId: string): Pair => ({ en: dayInWords(stormId, "en"), hi: dayInWords(stormId, "hi") })

/** "In the storm of ..." or "With only Juhi Khalwa closed". */
function occasion(stormId: string): Pair {
  if (stormId === JUHI_ONLY) return { en: "with only Juhi Khalwa closed", hi: "सिर्फ जूही खलवा बंद होने पर" }
  const { en, hi } = stormName(stormId)
  return { en: `in the storm of ${en}`, hi: `${hi} की बारिश में` }
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

const joined = (names: string[], and: string) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}`

const inSentence = (name: string) => name.replace(/^Unnamed/, "an unnamed")
// Before "की ओर", the Hindi description of an unnamed bridge changes its form.
const inSentenceHi = (name: string) => name.replace("का एक बिना नाम का पुल", "के एक बिना नाम के पुल")

async function trafficText(city: City, stormId: string, data: Data): Promise<Pair> {
  const when = occasion(stormId)
  const named = stormId === JUHI_ONLY || stormId === BRIDGE_STORM
  const rows = bridgeRows(city, (await data.runs(stormId)).bridges, named)
  const gaining = rows.filter(({ verdict }) => verdict.match !== "Miss")
  const missed = rows.filter(({ verdict }) => verdict.match === "Miss")
  if (gaining.length === 0)
    return {
      en: `${capital(when.en)}, the four traffic settings do not agree on a bridge. It is too close to call.`,
      hi: `${when.hi} चारों ट्रैफिक सेटिंग किसी एक पुल पर सहमत नहीं हैं, इसलिए कुछ पक्का नहीं कहा जा सकता।`,
    }
  const text = {
    en:
      `${capital(when.en)}, the model moves traffic to ${joined(gaining.map((row) => inSentence(row.name)), "and")}. ` +
      "All four traffic settings agree.",
    hi:
      `${when.hi} मॉडल के अनुसार ट्रैफिक ${joined(gaining.map((row) => inSentenceHi(row.nameHi)), "और")} की ओर जाता है। ` +
      "चारों ट्रैफिक सेटिंग इस पर सहमत हैं।",
  }
  if (missed.length === 0) return text
  // Each missed bridge gets its own result, because one can be too close to call while another loses traffic.
  const isOpen = ({ verdict }: BridgeRow) => verdict.model === "Too close to call"
  const [open, losing] = [missed.filter(isOpen), missed.filter((row) => !isOpen(row))]
  const names = (rows: BridgeRow[]) => joined(rows.map((row) => row.name), "and")
  const namesHi = (rows: BridgeRow[]) => joined(rows.map((row) => row.nameHi), "और")
  const en = [
    open.length > 0 && `at ${names(open)}, which the model finds too close to call`,
    losing.length > 0 && `at ${names(losing)}, where the model finds less traffic`,
  ].filter((clause) => clause !== false)
  const hi = [
    open.length > 0 && `${namesHi(open)} पर भी जाम बताया गया था, जिस पर मॉडल कुछ पक्का नहीं कह सकता`,
    losing.length > 0 && `${namesHi(losing)} पर भी${open.length > 0 ? "" : " जाम बताया गया था"}, जहाँ मॉडल में ट्रैफिक घटता है`,
  ].filter((clause) => clause !== false)
  return {
    en: `${text.en} The news also reported a jam ${en.join(", and ")}.`,
    hi: `${text.hi} खबर में ${hi.join(", और ")}।`,
  }
}

/** Said first when a question is about closing one place, because only the underpass was calculated on its own. */
const noSingleClosure = (spot: Spot): Pair => ({
  en: `Raasta has no separate result for closing ${spot.nameEn} alone.`,
  hi: `रास्ता के पास सिर्फ ${spot.nameHi} बंद होने का अलग नतीजा नहीं है।`,
})

async function bridgeText(city: City, stormId: string, bridgeId: string, data: Data): Promise<Pair> {
  const bridge = city.bridges.find((b) => b.id === bridgeId)
  const result = (await data.runs(stormId)).bridges.find((b) => b.id === bridgeId)
  if (!bridge || !result) throw new Error(`No result is stored for the bridge ${bridgeId}.`)
  const [en, hi] = [bridge.name, BRIDGES[bridgeId].hi]
  const when = occasion(stormId)
  const sentences: Record<string, Pair> = {
    "Gains the most": {
      en: `${en} gains more traffic than any other bridge ${when.en}. All four traffic settings agree.`,
      hi: `${when.hi} ${hi} पर बाकी सभी पुलों से ज़्यादा ट्रैफिक बढ़ता है। चारों ट्रैफिक सेटिंग इस पर सहमत हैं।`,
    },
    "In the top three": {
      en: `${en} is one of the three bridges that gain the most traffic ${when.en}. All four traffic settings agree.`,
      hi: `${when.hi} ${hi} उन तीन पुलों में है जिन पर ट्रैफिक सबसे ज़्यादा बढ़ता है। चारों ट्रैफिक सेटिंग इस पर सहमत हैं।`,
    },
    "Loses traffic": {
      en: `${en} loses traffic ${when.en}, in all four traffic settings.`,
      hi: `${when.hi} ${hi} पर ट्रैफिक घटता है, चारों ट्रैफिक सेटिंग में।`,
    },
    "Too close to call": {
      en: `The result for ${en} is too close to call ${when.en}: the four traffic settings disagree.`,
      hi: `${when.hi} ${hi} के बारे में कुछ पक्का नहीं कहा जा सकता: चारों ट्रैफिक सेटिंग सहमत नहीं हैं।`,
    },
  }
  const text = sentences[bridgeVerdict(result, null).model]
  if (!bridge.reportedAs || (stormId !== JUHI_ONLY && stormId !== BRIDGE_STORM)) return text
  const jam = stormName(BRIDGE_STORM)
  return {
    en: `${text.en} The news reported a jam there on ${jam.en}.`,
    hi: `${text.hi} खबर के अनुसार ${jam.hi} को वहाँ जाम लगा था।`,
  }
}

async function tripText(stormId: string, data: Data): Promise<Pair> {
  const { dry, storm } = tripChange(await data.runs(stormId), null)
  const [added, before, after] = [storm - dry, dry, storm].map((minutes) => minutes.toFixed(1))
  const closure = stormId === JUHI_ONLY
  const { en, hi } = stormName(closure ? BRIDGE_STORM : stormId)
  return {
    en:
      `${closure ? "Closing only Juhi Khalwa" : `The storm of ${en}`} adds about ${added} minutes to the average trip ` +
      `across the city: ${before} minutes on a dry day and ${after} ${closure ? "with the underpass closed" : "in the storm"}.`,
    hi:
      `${closure ? "सिर्फ जूही खलवा बंद होने पर" : `${hi} की बारिश में`} शहर का औसत सफर करीब ${added} मिनट लंबा हो जाता है: ` +
      `सूखे दिन ${before} मिनट और ${closure ? "अंडरपास बंद होने पर" : "बारिश में"} ${after} मिनट।`,
  }
}

async function repairText(city: City, stormId: string, data: Data): Promise<{ text: Pair; first: Spot | null }> {
  const { repairs } = await data.runs(stormId)
  const { first: firstId } = repairVerdict(repairs)
  const first = city.spots.find((spot) => spot.id === firstId)
  const saved = repairs.find((repair) => repair.spotId === firstId)?.saved
  if (!first || !saved) {
    const { en, hi } = stormName(stormId)
    return {
      first: null,
      text: {
        en: `Too close to call. For the storm of ${en} the four traffic settings put different places first.`,
        hi: `कुछ पक्का नहीं कहा जा सकता। ${hi} की बारिश के लिए चारों ट्रैफिक सेटिंग अलग-अलग जगह को पहले रखती हैं।`,
      },
    }
  }
  const [least, most] = [Math.min(...saved).toFixed(1), Math.max(...saved).toFixed(1)]
  return {
    first,
    text: {
      en:
        `${first.nameEn}. Keeping it open takes ${least} to ${most} minutes off the average trip, more than any other ` +
        `single place, in all four traffic settings.${first.id === PLANNED_BRIDGE_SPOT ? " A bridge is planned there." : ""}`,
      hi:
        `${first.nameHi}। इसे खुला रखने से औसत सफर ${least} से ${most} मिनट घटता है, जो किसी भी दूसरी एक जगह से ज़्यादा है। ` +
        `चारों ट्रैफिक सेटिंग इस पर सहमत हैं।${first.id === PLANNED_BRIDGE_SPOT ? " वहाँ एक पुल बनाने की योजना है।" : ""}`,
    },
  }
}

const reportIn = (storm: Storm, spot: Spot) => storm.reports.find((report) => report.spotId === spot.id)

/** The storm asked about if it flooded this place, or else the latest one that did. */
function stormWith(city: City, spot: Spot, stormId: string): Storm {
  const all = scenarios(city)
  const asked = all.find((storm) => storm.id === stormId)
  if (asked && reportIn(asked, spot)) return asked
  const latest = [...city.storms].reverse().find((storm) => reportIn(storm, spot))
  if (!latest) throw new Error(`No storm in city.json flooded ${spot.id}.`)
  return latest
}

/** Said first when the storm asked about did not flood the place, before the storm that did. */
function notNamed(spot: Spot, stormId: string): Pair {
  if (stormId === JUHI_ONLY)
    return {
      en: "With only Juhi Khalwa closed, no other road is flooded.",
      hi: "सिर्फ जूही खलवा बंद होने पर कोई और सड़क पानी में नहीं है।",
    }
  const { en, hi } = stormName(stormId)
  return {
    en: `The news reports of ${en} do not name ${spot.nameEn}.`,
    hi: `${hi} की खबरों में ${spot.nameHi} का नाम नहीं है।`,
  }
}

function placeText(city: City, spot: Spot, storm: Storm): Pair {
  const total = city.storms.length
  const { en, hi } = stormName(storm.id === JUHI_ONLY ? BRIDGE_STORM : storm.id)
  const closed = reportIn(storm, spot)?.closed
  return {
    en:
      `${spot.nameEn} was reported under water in ${spot.stormCount} of the ${total} storms of 2025. On ${en} ` +
      (closed ? "it was closed to traffic." : "it was not reported closed, so the model slows it to 5 km/h."),
    hi:
      `खबरों के अनुसार 2025 की ${total} में से ${spot.stormCount} बारिशों में ${spot.nameHi} पर पानी भरा। ` +
      (closed ? `${hi} को यह रास्ता बंद रहा।` : `${hi} को इसके बंद होने की खबर नहीं थी, इसलिए मॉडल में वहाँ की रफ्तार 5 किमी प्रति घंटा रखी गई है।`),
  }
}

function reportedText(city: City, storm: Storm): Pair {
  const { en, hi } = stormName(storm.id)
  const total = storm.reports.length
  const closed = city.spots.filter(({ id }) => storm.reports.some((report) => report.closed && report.spotId === id))
  const names = (key: "nameEn" | "nameHi") => closed.map((spot) => spot[key]).join("; ")
  return {
    en:
      `On ${en} the news reported ${total} places under water. ` +
      `${closed.length > 0 ? `Closed: ${names("nameEn")}.` : "None was reported closed."} The panel lists them all.`,
    hi:
      `${hi} की खबरों के अनुसार ${total} जगहों पर पानी भरा। ` +
      `${closed.length > 0 ? `बंद: ${names("nameHi")}।` : "किसी के बंद होने की खबर नहीं थी।"} सभी जगहें पैनल की सूची में हैं।`,
  }
}

const unknownPlace = (city: City): Pair => ({
  en: `That place is not among the ${city.spots.length} places in the news reports Raasta uses. This does not mean that it stays dry.`,
  hi: `यह जगह उन ${city.spots.length} जगहों में नहीं है जो रास्ता की खबरों में हैं। इसका मतलब यह नहीं कि वहाँ पानी नहीं भरता।`,
})

const testsText = (passed: number, total: number): Pair => ({
  en: `${passed} of ${total} checks passed. The page lists each one, the missed ones first, and says where the model falls short.`,
  hi: `${total} में से ${passed} जाँचें सफल रहीं। खुले पेज पर हर जाँच दी गई है, असफल जाँच सबसे पहले, और मॉडल की कमियाँ भी।`,
})

function liveText(spot: Spot | undefined): Pair {
  const text = {
    en: "Raasta does not know what is flooded now and makes no forecast. It is a planning model built on five storms of 2025.",
    hi: "रास्ता को यह नहीं पता कि अभी कहाँ पानी भरा है, और यह कोई पूर्वानुमान नहीं देता। यह 2025 की पाँच बारिशों पर बना योजना मॉडल है।",
  }
  if (!spot) return text
  const times = spot.stormCount === 1 ? "once" : `${spot.stormCount} times`
  return {
    en: `${text.en} In those storms, ${spot.nameEn} was reported under water ${times}.`,
    hi: `${text.hi} उन बारिशों में ${spot.nameHi} पर ${spot.stormCount} बार पानी भरने की खबर आई।`,
  }
}
