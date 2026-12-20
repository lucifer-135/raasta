// Shapes of the files that `python -m raasta export` writes. Coordinates are whole metres east
// and north of the pipeline origin, stored as flat lists: [east, north, east, north, ...].

export type Road = { id: number; cls: string; name: string; path: number[] }

export type Bridge = { id: string; name: string; at: [number, number]; reported: boolean }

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

export type StormRuns = {
  stormId: string
  normal: RunData
  storm: RunData
  fixes: Record<string, RunData>
  bridges: { id: string; gain: number[]; rank: number[]; agreed: boolean }[]
  repairs: { spotId: string; saved: number[]; agreedFirst: boolean }[]
}
