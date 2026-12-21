import { expect, test } from "vitest"
import type { BridgeResult, City, Repair, StormRuns } from "../data/types"
import { bridgeRows, bridgeVerdict, repairVerdict, tripChange } from "./verdicts"

// Figures from runs/juhi-only.json and runs/2025-09-08.json.
const naya: BridgeResult = { id: "naya", gain: [2.9, 6, 2.72, 4.74], rank: [1, 1, 1, 1], agreed: true }
const unnamed: BridgeResult = { id: "26.4555_80.2942", gain: [1.55, 2.68, 1.64, 4.23], rank: [3, 2, 2, 2], agreed: true }
const govindnagar: BridgeResult = { id: "govindnagar", gain: [0.65, 0.56, 0.34, 1.05], rank: [4, 5, 5, 6], agreed: false }
const jhakarkati: BridgeResult = { id: "jhakarkati", gain: [-1.81, -0.48, -1.34, -5.54], rank: [19, 19, 19, 19], agreed: false }
const ghantaghar: BridgeResult = { id: "26.4535_80.3471", gain: [0.29, 1.36, 0.15, 0.23], rank: [6, 4, 9, 8], agreed: false }

test("a bridge the model and the news both name is a match", () => {
  expect(bridgeVerdict(naya, "Naya Pul")).toEqual({ model: "Gains the most", news: "Naya Pul", match: "Match" })
})

test("a bridge the news names and the model does not is a miss", () => {
  expect(bridgeVerdict(govindnagar, "Govindpuri bridge")).toEqual({
    model: "Too close to call",
    news: "Govindpuri bridge",
    match: "Miss",
  })
})

test("a bridge that loses traffic in every setting is not called too close to call", () => {
  expect(bridgeVerdict(jhakarkati, "Jhakarkati bridge")).toEqual({
    model: "Loses traffic",
    news: "Jhakarkati bridge",
    match: "Miss",
  })
})

test("a gain the news does not mention is neither a match nor a miss", () => {
  expect(bridgeVerdict(unnamed, null)).toEqual({ model: "In the top three", news: "Not named", match: "Not reported" })
})

test("a bridge nobody names is no finding", () => {
  expect(bridgeVerdict(ghantaghar, null).match).toBe("No finding")
})

const city = {
  bridges: [
    { id: "naya", name: "Naya Flyover", at: [2229, -1601], reportedAs: "Naya Pul" },
    { id: "govindnagar", name: "Govindnagar Flyover", at: [-1049, -636], reportedAs: "Govindpuri bridge" },
    { id: "jhakarkati", name: "Jhakarkati Flyover", at: [1918, -890], reportedAs: "Jhakarkati bridge" },
    { id: "26.4555_80.2942", name: "", at: [-2560, -501], reportedAs: null },
    { id: "26.4521_80.2946", name: "", at: [-2522, -872], reportedAs: null },
    { id: "26.4535_80.3471", name: "Ghantaghar Flyover", at: [2687, -718], reportedAs: null },
  ],
  spots: [{ id: "juhi-khalwa", lines: [[1259, -836, 1228, -958]] }],
} as unknown as City
const all = [jhakarkati, unnamed, ghantaghar, naya, govindnagar]

test("beside the news, every reported bridge is listed, misses included", () => {
  const rows = bridgeRows(city, all, true)
  expect(rows.map((row) => [row.id, row.verdict.match])).toEqual([
    ["naya", "Match"],
    ["26.4555_80.2942", "Not reported"],
    ["govindnagar", "Miss"],
    ["jhakarkati", "Miss"],
  ])
  expect(rows.find((row) => row.id === "govindnagar")?.verdict.news).toBe("Govindpuri bridge")
})

test("without a news report, only findings are listed", () => {
  expect(bridgeRows(city, all, false).map((row) => row.id)).toEqual(["naya", "26.4555_80.2942"])
})

test("an unnamed bridge is described by its place, and one road over two lines is listed once", () => {
  const second: BridgeResult = { ...unnamed, id: "26.4521_80.2946", rank: [3, 3, 3, 3] }
  const rows = bridgeRows(city, [second, unnamed], false)
  expect(rows.map((row) => row.name)).toEqual(["Unnamed bridge 3.8 km west of Juhi Khalwa"])
  expect(rows[0].id).toBe("26.4555_80.2942")
})

const juhi: Repair = { spotId: "juhi-khalwa", saved: [0.305, 0.559, 0.305, 0.458], agreedFirst: true }
const fazalganj: Repair = { spotId: "fazalganj", saved: [0.1, 0.2, 0.1, 0.1], agreedFirst: false }
const vijayNagar: Repair = { spotId: "vijay-nagar", saved: [0.1, 0.1, 0.2, 0.1], agreedFirst: false }

test("one repair is named only when every setting puts it first", () => {
  expect(repairVerdict([juhi, fazalganj])).toEqual({ first: "juhi-khalwa", undecided: ["fazalganj"] })
  expect(repairVerdict([fazalganj, vijayNagar])).toEqual({ first: null, undecided: ["fazalganj", "vijay-nagar"] })
})

const runs = {
  normal: { meanMinutes: 35.03 },
  storm: { meanMinutes: 37.8 },
  fixes: { "juhi-khalwa": { meanMinutes: 37.39 }, "moti-jheel": { meanMinutes: 37.78 } },
} as unknown as StormRuns

test("trip time is compared before and after a fix", () => {
  const change = tripChange(runs, "juhi-khalwa")
  expect(change.dry).toBe(35)
  expect(change.storm).toBe(37.8)
  expect(change.fixed).toBe(37.4)
  expect(change.sentence).toBe("The fix takes back about 0.4 of the 2.8 minutes this storm adds.")
})

test("a change too small to show is said to be small", () => {
  expect(tripChange(runs, "moti-jheel").sentence).toBe("The fix changes the average trip by less than 0.1 minutes.")
})

test("before any fix there is only the storm to report", () => {
  expect(tripChange(runs, null)).toEqual({
    dry: 35,
    storm: 37.8,
    fixed: null,
    sentence: "This storm adds about 2.8 minutes to the average trip.",
  })
})

test("one closed underpass is not called a storm", () => {
  expect(tripChange(runs, null, "closure").sentence).toBe("This closure adds about 2.8 minutes to the average trip.")
})

test("the sentence agrees with the rounded figures shown above it", () => {
  // The screen shows 35.0 and 35.5, so "adds 0.4" would look like a mistake.
  const closure = { normal: { meanMinutes: 35.03 }, storm: { meanMinutes: 35.46 }, fixes: {} } as unknown as StormRuns
  expect(tripChange(closure, null, "closure").sentence).toBe("This closure adds about 0.5 minutes to the average trip.")
})

test("two bridges that share a real name are both listed", () => {
  const twin: BridgeResult = { id: "26.4544_80.3118", gain: [9, 9, 9, 9], rank: [1, 1, 1, 1], agreed: true }
  const withTwin = {
    ...city,
    bridges: [...city.bridges, { id: twin.id, name: "Govindnagar Flyover", at: [-816, -620], reportedAs: null }],
  } as unknown as City
  expect(bridgeRows(withTwin, [twin, govindnagar], true).map((row) => row.id)).toEqual([twin.id, "govindnagar"])
})
