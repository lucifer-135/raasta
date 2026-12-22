import type { City, StormRuns, TestData } from "./types"

async function get(path: string): Promise<Response> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`).catch(() => {
    throw new Error("The map data could not be loaded. Check the internet connection.")
  })
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status}).`)
  return response
}

const kept = new Map<string, Promise<unknown>>()

/** Each file is loaded once and then kept, so that it can be shown again without a connection. */
function getJson<T>(path: string): Promise<T> {
  let file = kept.get(path)
  if (!file) {
    file = get(path).then((response) => response.json())
    kept.set(path, file)
    // Only what arrived is worth keeping. A failed file is asked for again the next time.
    file.catch(() => kept.delete(path))
  }
  return file as Promise<T>
}

export const loadCity = () => getJson<City>("city.json")

/** Eight bytes for each block of buildings; see blockTiles. */
export const loadBuildings = async () => (await get("buildings.bin")).arrayBuffer()

export const loadRuns = (stormId: string) => getJson<StormRuns>(`runs/${stormId}.json`)

export async function loadChecks(): Promise<TestData> {
  const [checks, hindi, photos, pages, questions] = await Promise.all([
    getJson<TestData["checks"]>("checks.json"),
    getJson<TestData["hindi"]>("hindi_check.json"),
    getJson<TestData["photos"]>("photo_check.json"),
    getJson<TestData["pages"]>("page_check.json"),
    getJson<TestData["questions"]>("question_check.json"),
  ])
  return { checks, hindi, photos, pages, questions }
}

/** Loads what the first screen does not need, one file after the other so that the map stays smooth. */
export async function keepForLater(stormIds: string[]): Promise<void> {
  for (const load of [...stormIds.map((id) => () => loadRuns(id)), loadChecks]) {
    try {
      await load()
    } catch {
      // Nobody has asked for this file yet. If it still fails when somebody does, that screen says so.
    }
  }
}
