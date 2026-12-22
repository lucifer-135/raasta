import { expect, test } from "vitest"
import type { Bridge, City, Spot, StormRuns } from "../data/types"
import { buildDutySheet } from "./dutyContent"

const spot = (id: string, stormCount: number) =>
  ({ id, nameEn: id, nameHi: `${id} (hi)`, stormCount, lines: [[0, 0, 100, 0]] }) as unknown as Spot
const bridge = (id: string, reportedAs: string | null = null): Bridge => ({ id, name: id, at: [0, 0], reportedAs })
const storm = (id: string, title: string, sourceUrl: string) => ({
  id,
  title,
  reports: [
    { spotId: "juhi-khalwa", closed: true, evidence: "", sourceUrl },
    { spotId: "panki", closed: false, evidence: "", sourceUrl },
  ],
})
const city = {
  spots: [spot("juhi-khalwa", 4), spot("panki", 1), spot("fazalganj", 5), spot("gwaltoli", 3)],
  bridges: [bridge("naya", "Naya Pul"), bridge("jhakarkati", "Jhakarkati bridge"), bridge("western"), bridge("quiet")],
  storms: [storm("2025-07-05", "5 July 2025", "https://a.example"), storm("2025-09-08", "8 September 2025", "https://b.example")],
} as unknown as City
const gains = { gain: [9, 9, 9, 9], rank: [1, 1, 1, 1], agreed: true }
const loses = { gain: [-1, -1, -1, -1], rank: [9, 9, 9, 9], agreed: false }
const runs = {
  stormId: "2025-09-08",
  repairs: [
    { spotId: "panki", saved: [0, 0, 0, 0], agreedFirst: false },
    { spotId: "juhi-khalwa", saved: [1, 1, 1, 1], agreedFirst: true },
  ],
  bridges: [
    { id: "naya", ...gains },
    { id: "western", ...gains, gain: [5, 5, 5, 5] },
    { id: "jhakarkati", ...loses },
    { id: "quiet", ...loses, gain: [-2, -2, -2, -2] },
  ],
} as unknown as StormRuns

test("pumpNext is ordered by how many of the five storms flooded the spot", () => {
  const { pumpFirst, pumpNext } = buildDutySheet(city, runs, [])
  expect(pumpFirst).toEqual({ nameEn: "juhi-khalwa", nameHi: "juhi-khalwa (hi)", stormCount: 4 })
  expect(pumpNext.map((s) => [s.nameEn, s.stormCount])).toEqual([["fazalganj", 5], ["gwaltoli", 3], ["panki", 1]])
})

test("pumpNext holds at most 8 spots, and leaves out a tie that does not fit whole", () => {
  const spots = [...Array(7)].map((_, i) => spot(`often-${i}`, 4)).concat(spot("tied-a", 2), spot("tied-b", 2))
  expect(buildDutySheet({ ...city, spots }, runs, []).pumpNext.map((s) => s.stormCount)).toEqual(Array(7).fill(4))
  expect(buildDutySheet({ ...city, spots: spots.slice(0, 8) }, runs, []).pumpNext).toHaveLength(8)
})

test("pumpFirst is null when no repair is agreed", () => {
  const undecided = { ...runs, repairs: runs.repairs.map((r) => ({ ...r, agreedFirst: false })) }
  const { pumpFirst, pumpNext } = buildDutySheet(city, undecided, [])
  expect(pumpFirst).toBeNull()
  expect(pumpNext.map((s) => s.nameEn)).toContain("juhi-khalwa")
})

test("a reported bridge the model missed is staffed, and says that the news is the only reason", () => {
  expect(buildDutySheet(city, runs, []).staffBridges).toEqual([
    { name: "naya", nameHi: "नया फ्लाईओवर", gainsTraffic: true, reportedJammed: true },
    { name: "western", nameHi: "western", gainsTraffic: true, reportedJammed: false },
    { name: "jhakarkati", nameHi: "झकरकटी फ्लाईओवर", gainsTraffic: false, reportedJammed: true },
  ])
})

test("the sheet for another storm leaves out bridges that were only jammed on 8 September", () => {
  const { staffBridges } = buildDutySheet(city, { ...runs, stormId: "2025-07-05" }, [])
  expect(staffBridges).toEqual([
    { name: "naya", nameHi: "नया फ्लाईओवर", gainsTraffic: true, reportedJammed: false },
    { name: "western", nameHi: "western", gainsTraffic: true, reportedJammed: false },
  ])
})

test("each storm's news report is listed once, and added reports are passed on", () => {
  const added = [{ place: "तिलक नगर", date: null, depthCm: 30 }]
  const sheet = buildDutySheet(city, runs, added)
  expect(sheet.added).toEqual(added)
  expect(sheet.sources).toEqual([
    { stormId: "2025-07-05", url: "https://a.example" },
    { stormId: "2025-09-08", url: "https://b.example" },
  ])
})
