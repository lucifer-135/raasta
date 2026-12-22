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
  /** One point for every `peoplePerLight` people, in the 100 m cell where they live. */
  homes: { peoplePerLight: number; at: number[] }
  grid: { west: number; south: number; cellM: number; cols: number; rows: number }
  /** Where the picture ground.png lies. */
  ground: { west: number; south: number; cellM: number; cols: number; rows: number }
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

type CheckBase = {
  claim: string
  method: string
  target: string
  result: string
  passed: boolean
  /** Part of the stop rule that was set before the test ran. */
  gate: boolean
}
type JamScore = { auc: number; p: number; places: number }

/** One entry of `checks.json`. The details listed here are only those the app shows. */
export type Check = CheckBase &
  (
    | { id: "junctions" }
    | { id: "first_repair" }
    | {
        id: "bridges"
        /** What was decided once the result was known. */
        afterResult?: string
        /** Runs are named "<scenario> <traffic setting>". */
        details: {
          topThree: Record<string, string[]>
          jhakarkatiRank: Record<string, number>
          namedBridgesFoundByNearestThree: number
        }
      }
    | { id: "jams"; details: { jams: number; bySetting: Record<string, { placesWithoutFloodedRoads: JamScore }> } }
  )

/** `hindi_check.json`, `photo_check.json` and `page_check.json`, written by `scripts/score-reports.ts`. */
export type HindiCheck = {
  model: string
  sentences: number
  correct: number
  total: number
  stated: Record<"place" | "date" | "depthCm", Score>
  invented: number
  target: number
  passed: boolean
}

type Score = { correct: number; total: number }

/** `question_check.json`, written by `scripts/score-questions.ts`. */
export type QuestionCheck = Score & {
  model: string
  hindi: Score
  /** The questions that Raasta must not answer, such as those about the water right now. */
  refused: Score
  target: number
  passed: boolean
}

/** Everything the test page shows. */
export type TestData = {
  checks: Check[]
  /** The report reader on the text of news sentences. */
  hindi: HindiCheck
  /** The same sentences read from photos held close to the story. */
  photos: HindiCheck
  /** The same sentences read from photos of the whole page. */
  pages: HindiCheck
  questions: QuestionCheck
}
