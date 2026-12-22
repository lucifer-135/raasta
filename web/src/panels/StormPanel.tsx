import { useState, type Dispatch, type ReactNode } from "react"
import type { City, Report, Storm, StormRuns } from "../data/types"
import { BRIDGE_STORM, JUHI_ONLY } from "../story/scenarios"
import type { Story, StoryAction } from "../story/story"
import { BridgePanel } from "./BridgePanel"
import { FixButton, RepairPanel, TripTime } from "./RepairPanel"
import { bridgeRows, repairVerdict, tripChange } from "./verdicts"

type Props = {
  city: City
  storm: Storm
  story: Story
  runs: StormRuns | null
  underpassRuns: StormRuns | null
  dispatch: Dispatch<StoryAction>
  /** Stands under the opening sentence. */
  children: ReactNode
}

/** Everything the app says about the chosen storm. The findings appear once the storm is played. */
export function StormPanel({ city, storm, story, runs, underpassRuns, dispatch, children }: Props) {
  const played = story.phase === "storm"
  const juhiOnly = storm.id === JUHI_ONLY
  const repair = repairVerdict(runs?.repairs ?? [])
  const source = city.storms.find((s) => s.id === BRIDGE_STORM)?.reports[0]?.sourceUrl
  return (
    <section aria-labelledby="storm-title">
      <h1 id="storm-title">{storm.title}</h1>
      <p className="lead">{leadText(storm, played, juhiOnly)}</p>
      {children}
      {played && runs && (
        <>
          <TripTime change={tripChange(runs, story.fixedSpotId, juhiOnly ? "closure" : "storm")} />
          {(juhiOnly || storm.id === BRIDGE_STORM) && underpassRuns && (
            <BridgePanel
              title="Where the underpass traffic goes"
              rows={bridgeRows(city, underpassRuns.bridges, true)}
              withNews
            >
              The model with only Juhi Khalwa closed, beside the{" "}
              <a href={source} target="_blank" rel="noreferrer">
                Amar Ujala report of 9 September 2025
              </a>
              .
            </BridgePanel>
          )}
          {!juhiOnly && (
            <>
              <RepairPanel city={city} runs={runs} verdict={repair} story={story} dispatch={dispatch} />
              <BridgePanel
                title="Where traffic moves in the whole storm"
                rows={bridgeRows(city, runs.bridges, storm.id === BRIDGE_STORM)}
                withNews={storm.id === BRIDGE_STORM}
              >
                The model before any repair, with every road listed below closed or slowed.
              </BridgePanel>
            </>
          )}
          <p className="rule">
            A bridge is a finding only if it gains traffic and ranks in the top three of {city.bridges.length} in all
            four traffic settings.
          </p>
        </>
      )}
      <h2>Roads reported under water</h2>
      <ReportList
        key={storm.id}
        city={city}
        reports={storm.reports}
        story={story}
        canFix={(spotId) => played && runs !== null && spotId in runs.fixes && spotId !== repair.first}
        dispatch={dispatch}
      />
      <p className="rule">
        A road counts as closed when the report says it was barricaded or under at least 30 cm of water. Other
        reported roads are slowed to 5 km/h.
      </p>
      <p className="credit">
        Roads © OpenStreetMap contributors, downloaded {city.osmTime.slice(0, 10)}. Buildings: Google Open Buildings 2.5D Temporal,
        2023. Population: WorldPop 2020. Both CC BY 4.0.
      </p>
    </section>
  )
}

function leadText(storm: Storm, played: boolean, juhiOnly: boolean): string {
  if (!played)
    return juhiOnly
      ? "Traffic on a dry day. Close the underpass to see where its own traffic goes."
      : "Traffic on a dry day. Play the storm to close and slow the roads the news reported."
  if (juhiOnly) return "Only the Juhi Khalwa underpass is closed. The moving lines show where its traffic goes instead."
  const closed = storm.reports.filter((report) => report.closed).length
  const places = (count: number) => `${count} ${count === 1 ? "place" : "places"}`
  const slowed = `${places(storm.reports.length - closed)} slowed`
  return `${closed > 0 ? `${places(closed)} closed and ` : ""}${slowed}, as the news reported them.`
}

const SHORT_LIST = 6

type ReportListProps = {
  city: City
  reports: Report[]
  story: Story
  canFix: (spotId: string) => boolean
  dispatch: Dispatch<StoryAction>
}

function ReportList({ city, reports, story, canFix, dispatch }: ReportListProps) {
  const spots = new Map(city.spots.map((spot) => [spot.id, spot]))
  const [showAll, setShowAll] = useState(false)
  const closedFirst = [...reports].sort((a, b) => Number(b.closed) - Number(a.closed))
  // A place that was just fixed stays in the short list, or its Undo button would be hard to find again.
  const shown = closedFirst.filter((report, i) => showAll || i < SHORT_LIST || report.spotId === story.fixedSpotId)
  return (
    <>
      <ul className="reports">
        {shown.map((report) => {
          const spot = spots.get(report.spotId)
          if (!spot) return null
          const fixed = story.fixedSpotId === spot.id
          return (
            <li key={report.spotId} data-state={fixed ? "fixed" : report.closed ? "closed" : "slowed"}>
              <span className="state">{fixed ? "Fixed" : report.closed ? "Closed" : "Slowed"}</span>
              <span className="name">
                {spot.nameEn}
                <span lang="hi">{spot.nameHi}</span>
                {canFix(spot.id) && <FixButton spotId={spot.id} fixed={fixed} dispatch={dispatch} quiet />}
              </span>
              <a href={report.sourceUrl} target="_blank" rel="noreferrer">
                Source
              </a>
            </li>
          )
        })}
      </ul>
      {closedFirst.length > SHORT_LIST && (
        <button type="button" className="fix quiet" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer places" : `Show all ${closedFirst.length} places`}
        </button>
      )}
    </>
  )
}
