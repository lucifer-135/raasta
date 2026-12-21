import type { City } from "../data/types"
import { middlePoint } from "../map/geometry"
import type { ReportFields } from "./extract"

/** Where a report belongs: a known spot, a point clicked on the map, or not chosen yet. */
export type ReportLocation =
  | { kind: "none" }
  | { kind: "spot"; spotId: string }
  | { kind: "map"; at: [number, number] | null }

/** A report the user has checked. It marks the map and the duty sheet, never the traffic figures. */
export type AddedReport = ReportFields & { id: number; place: string; at: [number, number] }

export function locationPoint(city: Pick<City, "spots">, location: ReportLocation): [number, number] | null {
  if (location.kind === "map") return location.at
  const spot = location.kind === "spot" ? city.spots.find((s) => s.id === location.spotId) : undefined
  return spot ? middlePoint(spot.lines) : null
}
