import { useEffect, useMemo, useReducer, useState, type Dispatch } from "react"
import { loadCity, loadRuns } from "./data/load"
import type { City, Storm, StormRuns } from "./data/types"
import { PLANNED_BRIDGE_SPOT } from "./map/bridges"
import { MapView } from "./map/MapView"
import { JUHI_ONLY, scenarios } from "./story/scenarios"
import { currentRun, initialStory, storyReducer, type Story, type StoryAction } from "./story/story"

const hasWebGL2 = () => document.createElement("canvas").getContext("webgl2") !== null

export default function App() {
  const [story, dispatch] = useReducer(storyReducer, initialStory)
  const [city, setCity] = useState<City | null>(null)
  const [runs, setRuns] = useState<StormRuns | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const canDrawMap = useMemo(hasWebGL2, [])

  useEffect(() => {
    loadCity().then(setCity, (error: Error) => setLoadError(error.message))
  }, [])

  useEffect(() => {
    // A slow answer for a storm the user has already left must not replace the newer one.
    let wanted = true
    loadRuns(story.stormId).then(
      (loaded) => wanted && setRuns(loaded),
      (error: Error) => wanted && setLoadError(error.message),
    )
    return () => {
      wanted = false
    }
  }, [story.stormId])

  const list = useMemo(() => (city ? scenarios(city) : []), [city])
  const storm = list.find((s) => s.id === story.stormId)
  const shownRuns = runs?.stormId === story.stormId ? runs : null
  const run = shownRuns ? currentRun(story, shownRuns) : null
  const flooded = useMemo(
    () => (story.phase === "storm" && storm ? storm.reports.filter((r) => r.spotId !== story.fixedSpotId) : []),
    [story.phase, story.fixedSpotId, storm],
  )
  const runKey = `${story.stormId}/${story.phase}/${story.fixedSpotId ?? "none"}`
  const playLabel = story.stormId === JUHI_ONLY ? "Close the underpass" : "Play the storm"

  let stage
  if (loadError) stage = <p className="message">{loadError} Reload the page to try again.</p>
  else if (!canDrawMap)
    stage = (
      <p className="message">
        The map needs WebGL 2, which this browser has turned off or does not support. The storm details are still
        listed beside it.
      </p>
    )
  else if (city)
    stage = (
      <MapView
        city={city}
        flooded={flooded}
        run={run}
        runKey={runKey}
        playing={story.phase === "storm"}
        plannedBridge={story.fixedSpotId === PLANNED_BRIDGE_SPOT}
      />
    )
  else stage = <p className="message">Loading the roads of Kanpur…</p>

  return (
    <div className="app">
      <header className="bar">
        <p className="mark">
          <span>Raasta</span>
          <span lang="hi">रास्ता</span>
          <span className="place">Kanpur</span>
        </p>
        <label className="picker">
          Storm
          <select
            value={story.stormId}
            disabled={!city}
            onChange={(event) => dispatch({ type: "chooseStorm", stormId: event.target.value })}
          >
            <optgroup label="Storms in 2025">
              {list
                .filter((s) => s.id !== JUHI_ONLY)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
            </optgroup>
            {list.some((s) => s.id === JUHI_ONLY) && (
              <optgroup label="One closure">
                <option value={JUHI_ONLY}>Juhi Khalwa closed alone</option>
              </optgroup>
            )}
          </select>
        </label>
        <button
          className="play"
          type="button"
          disabled={!city}
          onClick={() => dispatch({ type: story.phase === "normal" ? "play" : "reset" })}
        >
          {story.phase === "normal" ? playLabel : "Back to normal"}
        </button>
        <p className="notice">Planning model, not a flood warning.</p>
      </header>
      <main className="stage">{stage}</main>
      <aside className="panel">
        {city && storm && (
          <StormPanel city={city} storm={storm} story={story} runs={shownRuns} dispatch={dispatch} />
        )}
      </aside>
    </div>
  )
}

type PanelProps = {
  city: City
  storm: Storm
  story: Story
  runs: StormRuns | null
  dispatch: Dispatch<StoryAction>
}

function StormPanel({ city, storm, story, runs, dispatch }: PanelProps) {
  const spots = new Map(city.spots.map((spot) => [spot.id, spot]))
  const reports = [...storm.reports].sort((a, b) => Number(b.closed) - Number(a.closed))
  const closed = reports.filter((r) => r.closed).length
  const played = story.phase === "storm"
  const juhiOnly = storm.id === JUHI_ONLY
  const places = (count: number) => `${count} ${count === 1 ? "place" : "places"}`
  let lead
  if (!played)
    lead = juhiOnly
      ? "Traffic on a dry day. Close the underpass to see where its own traffic goes."
      : "Traffic on a dry day. Play the storm to close and slow the roads the news reported."
  else
    lead = juhiOnly
      ? "Only the Juhi Khalwa underpass is closed. The moving lines show where its traffic goes instead."
      : `${places(closed)} closed and ${places(reports.length - closed)} slowed, as the news reported them.`
  return (
    <section aria-labelledby="storm-title">
      <h1 id="storm-title">{storm.title}</h1>
      <p className="lead">{lead}</p>
      <h2>Roads reported under water</h2>
      <ul className="reports">
        {reports.map((report) => {
          const spot = spots.get(report.spotId)
          if (!spot) return null
          const fixed = story.fixedSpotId === spot.id
          const canFix = played && runs !== null && spot.id in runs.fixes
          return (
            <li key={report.spotId} data-state={fixed ? "fixed" : report.closed ? "closed" : "slowed"}>
              <span className="state">{fixed ? "Fixed" : report.closed ? "Closed" : "Slowed"}</span>
              <span className="name">
                {spot.nameEn}
                <span lang="hi">{spot.nameHi}</span>
                {canFix && (
                  <button
                    type="button"
                    className="fix"
                    onClick={() => dispatch(fixed ? { type: "undoFix" } : { type: "fix", spotId: spot.id })}
                  >
                    {fixed ? "Undo the fix" : spot.id === PLANNED_BRIDGE_SPOT ? "Open the planned bridge" : "Fix this spot"}
                  </button>
                )}
              </span>
              <a href={report.sourceUrl} target="_blank" rel="noreferrer">
                Source
              </a>
            </li>
          )
        })}
      </ul>
      <p className="rule">
        A road counts as closed when the report says it was barricaded or under at least 30 cm of water. Other
        reported roads are slowed to 5 km/h.
      </p>
      <p className="credit">Roads © OpenStreetMap contributors, downloaded {city.osmTime.slice(0, 10)}.</p>
    </section>
  )
}
