// Shapes of the files that `python -m raasta export` writes. Coordinates are whole metres east
// and north of the pipeline origin, stored as flat lists: [east, north, east, north, ...].

export type Road = { id: number; cls: string; name: string; path: number[] }

/** `reportedAs` is the name used by the news report that called this bridge jammed, if one did. */
export type Bridge = { id: string; name: string; at: [number, number]; reportedAs: string | null }

export type Spot = {
  id: string
  nameEn: string
  nameHi: string
  aliases: string[]
  confidence: string
  outline: number[]
  lines: number[][]
  stormCount: number
}

export type Report = { spotId: string; closed: boolean; evidence: string; sourceUrl: string }

export type Storm = { id: string; title: string; reports: Report[] }

export type City = {
  osmTime: string
  roads: Road[]
  streets: number[][]
  rail: number[][]
  river: number[][]
  grid: { west: number; south: number; cellM: number; cols: number; rows: number }
  bridges: Bridge[]
  spots: Spot[]
  storms: Storm[]
}

export type RunData = { flow: number[]; delay: number[]; meanMinutes: number; trips: number[][] }

/** One value per traffic setting. `agreed` means it gains traffic and ranks in the top three in all of them. */
export type BridgeResult = { id: string; gain: number[]; rank: number[]; agreed: boolean }

/** `saved` is minutes off the average trip in each traffic setting. */
export type Repair = { spotId: string; saved: number[]; agreedFirst: boolean }

export type StormRuns = {
  stormId: string
  normal: RunData
  storm: RunData
  fixes: Record<string, RunData>
  bridges: BridgeResult[]
  repairs: Repair[]
}
