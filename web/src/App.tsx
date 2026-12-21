import { useCallback, useEffect, useMemo, useReducer, useState } from "react"
import { loadCity, loadRuns } from "./data/load"
import type { City, StormRuns } from "./data/types"
import { PLANNED_BRIDGE_SPOT } from "./map/bridges"
import { MapView } from "./map/MapView"
import { DutySheet } from "./panels/DutySheet"
import { buildDutySheet } from "./panels/dutyContent"
import { ReportBox } from "./panels/ReportBox"
import { StormPanel } from "./panels/StormPanel"
import { locationPoint, type AddedReport, type ReportLocation } from "./report/location"
import { JUHI_ONLY, scenarios } from "./story/scenarios"
import { currentRun, initialStory, storyReducer } from "./story/story"

const hasWebGL2 = () => document.createElement("canvas").getContext("webgl2") !== null

export default function App() {
  const [story, dispatch] = useReducer(storyReducer, initialStory)
  const [city, setCity] = useState<City | null>(null)
  const [runs, setRuns] = useState<StormRuns | null>(null)
  const [underpassRuns, setUnderpassRuns] = useState<StormRuns | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [added, setAdded] = useState<AddedReport[]>([])
  const [location, setLocation] = useState<ReportLocation>({ kind: "none" })
  // A driver reset takes the graphics context away for good, so the map is then built again.
  const [mapBuild, rebuildMap] = useReducer((build: number) => build + 1, 0)
  const canDrawMap = useMemo(hasWebGL2, [mapBuild])
  const reporting = story.view === "report"
  const draftAt = useMemo(() => (city && reporting ? locationPoint(city, location) : null), [city, reporting, location])
  const placeReport = useCallback((at: [number, number]) => setLocation({ kind: "map", at }), [])

  useEffect(() => {
    const fail = (error: Error) => setLoadError(error.message)
    loadCity().then(setCity, fail)
    // The news comparison needs this run while a storm is on screen, so it is loaded beside it.
    loadRuns(JUHI_ONLY).then(setUnderpassRuns, fail)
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
        key={mapBuild}
        city={city}
        flooded={flooded}
        run={run}
        runKey={runKey}
        playing={story.phase === "storm"}
        plannedBridge={story.fixedSpotId === PLANNED_BRIDGE_SPOT}
        reports={added}
        draftAt={draftAt}
        onPick={reporting && location.kind === "map" ? placeReport : null}
        onLost={rebuildMap}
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
        <button
          type="button"
          disabled={!city}
          aria-pressed={reporting}
          onClick={() => dispatch({ type: "show", view: reporting ? "map" : "report" })}
        >
          Add a report
        </button>
        <button
          type="button"
          disabled={!city}
          aria-pressed={story.view === "duty"}
          onClick={() => dispatch({ type: "show", view: story.view === "duty" ? "map" : "duty" })}
        >
          Duty sheet
        </button>
        <p className="notice">Planning model, not a flood warning.</p>
      </header>
      <main className="stage">
        {stage}
        {story.view === "duty" && city && storm && shownRuns && (
          <DutySheet
            stormTitle={storm.title}
            stormTotal={city.storms.length}
            sheet={buildDutySheet(city, shownRuns, added)}
            onClose={() => dispatch({ type: "show", view: "map" })}
          />
        )}
      </main>
      <aside className="panel">
        {city && storm && !reporting && (
          <StormPanel
            city={city}
            storm={storm}
            story={story}
            runs={shownRuns}
            underpassRuns={underpassRuns}
            dispatch={dispatch}
          />
        )}
        {/* Hidden rather than removed, so a half-checked report survives a look at the storm. */}
        {city && (
          <div hidden={!reporting}>
            <ReportBox
              city={city}
              canPick={canDrawMap}
              location={location}
              onLocation={setLocation}
              added={added}
              onAdd={(report) => setAdded((list) => [...list, { ...report, id: (list.at(-1)?.id ?? 0) + 1 }])}
              onRemove={(id) => setAdded((list) => list.filter((report) => report.id !== id))}
              onClose={() => dispatch({ type: "show", view: "map" })}
            />
          </div>
        )}
      </aside>
    </div>
  )
}
