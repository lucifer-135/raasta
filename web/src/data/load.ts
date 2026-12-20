import type { City, StormRuns } from "./types"

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`)
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status}).`)
  return (await response.json()) as T
}

export const loadCity = () => getJson<City>("city.json")

export const loadRuns = (stormId: string) => getJson<StormRuns>(`runs/${stormId}.json`)
