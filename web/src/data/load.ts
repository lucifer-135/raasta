import type { Check, City, HindiCheck, StormRuns } from "./types"

async function get(path: string): Promise<Response> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`)
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status}).`)
  return response
}

const getJson = async <T>(path: string) => (await (await get(path)).json()) as T

export const loadCity = () => getJson<City>("city.json")

/** Eight bytes for each block of buildings; see blockTiles. */
export const loadBuildings = async () => (await get("buildings.bin")).arrayBuffer()

export const loadRuns = (stormId: string) => getJson<StormRuns>(`runs/${stormId}.json`)

export const loadChecks = () => Promise.all([getJson<Check[]>("checks.json"), getJson<HindiCheck>("hindi_check.json")])
