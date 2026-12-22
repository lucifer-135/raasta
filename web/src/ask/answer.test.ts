import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import type { City, StormRuns, TestData } from "../data/types"
import { answerTo } from "./answer"
import type { Question } from "./question"

// The real files, because an answer is only right if it repeats what they say.
const read = <T>(file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8")) as T
const city = read<City>("city.json")
const data = {
  runs: async (stormId: string) => read<StormRuns>(`runs/${stormId}.json`),
  checks: async (): Promise<TestData> => ({
    checks: read("checks.json"),
    hindi: read("hindi_check.json"),
    photos: read("photo_check.json"),
    pages: read("page_check.json"),
    questions: read("question_check.json"),
  }),
}
const ask = (question: Partial<Question>, shownStorm = "2025-09-08") =>
  answerTo({ language: "en", topic: "other", stormId: null, spotId: null, bridgeId: null, ...question }, city, shownStorm, data)
const spot = (id: string) => city.spots.find((s) => s.id === id)!

test("where the underpass's traffic goes names the bridges and the one the model misses", async () => {
  const { text, stormId, view } = await ask({ topic: "traffic", stormId: "juhi-only" })
  expect(text).toBe(
    "With only Juhi Khalwa closed, the model moves traffic to Naya Flyover and Govindnagar Flyover. All four traffic " +
      "settings agree. The news also reported a jam at Jhakarkati Flyover, which the model finds too close to call.",
  )
  expect([stormId, view]).toEqual(["juhi-only", "map"])
})

test("each bridge that the news named and the model missed is described by its own result", async () => {
  const { text } = await ask({ topic: "traffic" })
  expect(text).toBe(
    "In the storm of 8 September 2025, the model moves traffic to Naya Flyover and an unnamed bridge 3.8 km west of " +
      "Juhi Khalwa. All four traffic settings agree. The news also reported a jam at Govindnagar Flyover, which the " +
      "model finds too close to call, and at Jhakarkati Flyover, where the model finds less traffic.",
  )
  const hindi = await ask({ topic: "traffic", language: "hi" })
  expect(hindi.text).toContain("गोविंदनगर फ्लाईओवर पर भी जाम बताया गया था, जिस पर मॉडल कुछ पक्का नहीं कह सकता")
  expect(hindi.text).toContain("झकरकटी फ्लाईओवर पर भी, जहाँ मॉडल में ट्रैफिक घटता है")
})

test("a question that names no storm is about the one on screen", async () => {
  const { text, stormId } = await ask({ topic: "traffic" }, "2025-06-29")
  expect(text).toMatch(/^In the storm of 29 June 2025, the model moves traffic to Naya Flyover\. All four/)
  expect(stormId).toBe("2025-06-29")
})

test("a Hindi question gets a Hindi answer with the same facts", async () => {
  const { text, language } = await ask({ topic: "traffic", language: "hi" })
  expect(language).toBe("hi")
  expect(text).toContain("8 सितंबर 2025")
  expect(text).toContain("नया फ्लाईओवर और जूही खलवा से 3.8 किमी पश्चिम के एक बिना नाम के पुल की ओर")
  expect(text).not.toMatch(/[A-Za-z]/)
})

test("trip times are the figures on the panel", async () => {
  expect((await ask({ topic: "trip" })).text).toBe(
    "The storm of 8 September 2025 adds about 2.8 minutes to the average trip across the city: 35.0 minutes on a dry " +
      "day and 37.8 in the storm.",
  )
})

test("the first repair is named only when the settings agree", async () => {
  const first = await ask({ topic: "repair" })
  expect(first.text).toMatch(/^Juhi Khalwa underpass\. Keeping it open takes 0\.3 to 0\.6 minutes off the average trip/)
  expect(first.at).toEqual(expect.arrayContaining([expect.any(Number)]))
  expect((await ask({ topic: "repair", stormId: "2025-06-29" })).text).toMatch(/^Too close to call\./)
  // One closure has nothing to choose between, so the storm it comes from answers.
  expect((await ask({ topic: "repair", stormId: "juhi-only" })).stormId).toBe("2025-09-08")
})

test("a place is answered with its storms and what was reported", async () => {
  const slowed = await ask({ topic: "place", spotId: "fazalganj" })
  expect(slowed.text).toBe(
    "Fazalganj to Kabadi Market was reported under water in 5 of the 5 storms of 2025. On 8 September 2025 " +
      "it was not reported closed, so the model slows it to 5 km/h.",
  )
  const [, nameHi] = [spot("juhi-khalwa").nameEn, spot("juhi-khalwa").nameHi]
  const closed = await ask({ topic: "place", spotId: "juhi-khalwa", language: "hi" })
  expect(closed.text).toContain(nameHi)
  expect(closed.text).toContain("बंद")
})

test("a place that stayed dry in the storm on screen is shown in a storm that flooded it", async () => {
  const { text, stormId } = await ask({ topic: "place", spotId: "juhi-khalwa" }, "2025-08-04")
  expect(stormId).toBe("2025-09-08")
  expect(text).toContain("On 8 September 2025 it was closed")
})

test("a place outside the reports is not called dry", async () => {
  const { text, view } = await ask({ topic: "place" })
  expect(text).toBe(
    "That place is not among the 31 places in the news reports Raasta uses. This does not mean that it stays dry.",
  )
  expect(view).toBeNull()
})

test("a bridge is answered in the words of the bridge table", async () => {
  const jhakarkati = await ask({ topic: "bridge", bridgeId: "jhakarkati", stormId: "juhi-only" })
  expect(jhakarkati.text).toBe(
    "The result for Jhakarkati Flyover is too close to call with only Juhi Khalwa closed: the four traffic settings " +
      "disagree. The news reported a jam there on 8 September 2025.",
  )
  expect(jhakarkati.at).toEqual(city.bridges.find((bridge) => bridge.id === "jhakarkati")!.at)
  expect((await ask({ topic: "bridge", bridgeId: "naya" })).text).toMatch(
    /^Naya Flyover gains more traffic than any other bridge in the storm of 8 September 2025/,
  )
  expect((await ask({ topic: "bridge", bridgeId: "jhakarkati" })).text).toMatch(/^Jhakarkati Flyover loses traffic/)
})

test("questions about now or tomorrow are refused, and say why", async () => {
  const { text, stormId, view } = await ask({ topic: "live", spotId: "juhi-khalwa" })
  expect(text).toBe(
    "Raasta does not know what is flooded now and makes no forecast. It is a planning model built on five storms of " +
      "2025. In those storms, Juhi Khalwa underpass was reported under water 4 times.",
  )
  expect([stormId, view]).toEqual([null, null])
})

test("trust and duty questions open their page", async () => {
  const trust = await ask({ topic: "tests" })
  expect(trust.view).toBe("tests")
  expect(trust.text).toMatch(/^6 of 8 checks passed/)
  const duty = await ask({ topic: "duty", stormId: "2025-07-05" })
  expect([duty.view, duty.stormId]).toEqual(["duty", "2025-07-05"])
})

test("anything else gets a list of what can be asked, in both languages", async () => {
  expect((await ask({})).text).toMatch(/^Raasta cannot answer that\./)
  expect((await ask({ language: "hi" })).text).not.toMatch(/[A-Za-z]/)
})

test("traffic questions that name the underpass and no storm are about that closure alone", async () => {
  for (const topic of ["traffic", "bridge", "trip"] as const)
    expect((await ask({ topic, spotId: "juhi-khalwa" })).stormId).toBe("juhi-only")
  expect((await ask({ topic: "traffic", spotId: "juhi-khalwa", stormId: "2025-06-29" })).stormId).toBe("2025-06-29")
})

test("a place that the storm asked about did not flood gets that answer first", async () => {
  const english = await ask({ topic: "place", spotId: "panki", stormId: "2025-07-05" })
  expect(english.text).toMatch(/^The news reports of 5 July 2025 do not name Panki\. Panki was reported under water in 2 of the 5/)
  const hindi = await ask({ language: "hi", topic: "place", spotId: "panki", stormId: "2025-07-05" })
  expect(hindi.text).toMatch(/^5 जुलाई 2025 की खबरों में पनकी का नाम नहीं है। /)
  // The storm on screen was not asked about, so it is not mentioned.
  expect((await ask({ topic: "place", spotId: "panki" }, "2025-07-05")).text).toMatch(/^Panki was reported/)
})

test("a place that stays dry when only the underpass closes gets that answer first", async () => {
  const { text } = await ask({ topic: "place", spotId: "fazalganj", stormId: "juhi-only" })
  expect(text).toMatch(/^With only Juhi Khalwa closed, no other road is flooded\. Fazalganj to Kabadi Market was reported/)
  const hindi = await ask({ language: "hi", topic: "place", spotId: "fazalganj", stormId: "juhi-only" })
  expect(hindi.text).toMatch(/^सिर्फ जूही खलवा बंद होने पर कोई और सड़क पानी में नहीं है। /)
})

test("a question about closing another place says that only the underpass has a result of its own", async () => {
  for (const topic of ["traffic", "trip"] as const) {
    const { text, stormId } = await ask({ topic, spotId: "fazalganj" })
    expect(text).toMatch(/^Raasta has no separate result for closing Fazalganj to Kabadi Market alone\. (In the|The) storm of 8 September 2025/)
    expect(stormId).toBe("2025-09-08")
  }
  const hindi = await ask({ topic: "traffic", spotId: "fazalganj", language: "hi" })
  expect(hindi.text).toMatch(/^रास्ता के पास सिर्फ फजलगंज से कबाड़ी मार्केट बंद होने का अलग नतीजा नहीं है। 8 सितंबर 2025/)
  // A bridge has its own result, so nothing is missing there.
  expect((await ask({ topic: "bridge", spotId: "fazalganj", bridgeId: "naya" })).text).toMatch(/^Naya Flyover gains/)
})

test("which places flooded in a storm is answered from its reports, also when it sounds like a question about today", async () => {
  const past = await ask({ topic: "live", stormId: "2025-09-08" })
  expect(past.text).toMatch(/^Raasta does not know what is flooded now/)
  expect(past.text).toMatch(
    /On 8 September 2025 the news reported 23 places under water\. Closed: Juhi Khalwa underpass\. The panel lists them all\.$/,
  )
  expect([past.stormId, past.view]).toEqual(["2025-09-08", "map"])
  const noneClosed = await ask({ topic: "place", stormId: "2025-08-04", language: "hi" })
  expect(noneClosed.text).toContain("4 अगस्त 2025 की खबरों के अनुसार 15 जगहों पर पानी भरा। किसी के बंद होने की खबर नहीं थी।")
  // One closure is not a storm with reports of its own.
  expect((await ask({ topic: "live", stormId: "juhi-only" })).stormId).toBeNull()
})
