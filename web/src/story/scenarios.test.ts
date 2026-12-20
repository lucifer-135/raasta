import { expect, test } from "vitest"
import { JUHI_ONLY, scenarios } from "./scenarios"

const juhi = { spotId: "juhi-khalwa", closed: true, evidence: "Shut by the police.", sourceUrl: "https://example.org/a" }
const city = {
  storms: [
    { id: "2025-08-04", title: "4 August 2025", reports: [{ ...juhi, closed: false }] },
    { id: "2025-09-08", title: "8 September 2025", reports: [{ ...juhi, spotId: "vip-road" }, juhi] },
  ],
}

test("the Juhi Khalwa view closes only the underpass, citing 8 September", () => {
  const list = scenarios(city)
  expect(list.map((s) => s.id)).toEqual(["2025-08-04", "2025-09-08", JUHI_ONLY])
  expect(list[2].reports).toEqual([juhi])
})
