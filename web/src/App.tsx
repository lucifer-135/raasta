import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import type { Answer } from "./ask/answer"
import type { Language } from "./ask/question"
import { keepForLater, loadBuildings, loadCity, loadRuns } from "./data/load"
import type { City, StormRuns } from "./data/types"
import { PLANNED_BRIDGE_SPOT } from "./map/bridges"
import { MapView } from "./map/MapView"
import { AskBox } from "./panels/AskBox"
import { DutySheet } from "./panels/DutySheet"
import { buildDutySheet } from "./panels/dutyContent"
import { ReportBox } from "./panels/ReportBox"
import { StormPanel } from "./panels/StormPanel"
import { TestsPage } from "./panels/TestsPage"
import { locationPoint, type AddedReport, type ReportLocation } from "./report/location"
import { JUHI_ONLY, scenarios } from "./story/scenarios"
import { currentRun, initialStory, movedOn, storyReducer, type Story } from "./story/story"
import { useBackButton } from "./story/useBackButton"

const hasWebGL2 = () => document.createElement("canvas").getContext("webgl2") !== null
const MAP_RETRY_MS = 2000

const PAGES: { view: Exclude<Story["view"], "map">; title: string }[] = [
  { view: "report", title: "Add a report" },
  { view: "duty", title: "Duty sheet" },
  { view: "tests", title: "How we tested" },
]

export default function App() {
  const [story, dispatch] = useReducer(storyReducer, initialStory)
  const [city, setCity] = useState<City | null>(null)
  const [buildings, setBuildings] = useState<ArrayBuffer | null>(null)
  const [runs, setRuns] = useState<StormRuns | null>(null)
  const [underpassRuns, setUnderpassRuns] = useState<StormRuns | null>(null)
  const [cityError, setCityError] = useState<string | null>(null)
  const [stormError, setStormError] = useState<string | null>(null)
  const [attempt, tryAgain] = useReducer((count: number) => count + 1, 0)
  const [added, setAdded] = useState<AddedReport[]>([])
  const [location, setLocation] = useState<ReportLocation>({ kind: "none" })
  // A driver reset takes the graphics context away for good, so the map is then built again.
  const [mapBuild, rebuildMap] = useReducer((build: number) => build + 1, 0)
  const canDrawMap = useMemo(hasWebGL2, [mapBuild])
  const lostMap = mapBuild > 0 && !canDrawMap
  // Right after a reset the browser may refuse a new context for a while, so the app keeps asking.
  useEffect(() => {
    if (!lostMap) return
    const retry = setTimeout(rebuildMap, MAP_RETRY_MS)
    return () => clearTimeout(retry)
  }, [lostMap, mapBuild])
  const reporting = story.view === "report"
  const draftAt = useMemo(() => (city && reporting ? locationPoint(city, location) : null), [city, reporting, location])
  const [sheetLanguage, setSheetLanguage] = useState<Language>("en")
  const [lookAt, setLookAt] = useState<[number, number] | null>(null)
  const openedFrom = useRef<HTMLElement | null>(null)
  const questionInput = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLElement>(null)
  const closeView = () => {
    if (story.view === "map") return
    dispatch({ type: "show", view: "map" })
    // The button that was pressed disappears with its page, so the keyboard goes back to where it came from.
    openedFrom.current?.focus()
  }
  useBackButton(story.view !== "map", closeView)
  // What changed stands at the top, and the panel may have been scrolled to the end of the last storm.
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
  }, [story.stormId, story.phase])

  const latestStory = useRef(story)
  useEffect(() => {
    latestStory.current = story
  }, [story])
  // AskBox calls the copy of this function from when the question was asked, so `story` is the one from then.
  const showAnswer = ({ stormId, view, at }: Answer, language: Language) => {
    if (movedOn(story, latestStory.current)) return
    dispatch({ type: "answer", stormId, view })
    if (view === "duty") setSheetLanguage(language)
    openedFrom.current = questionInput.current
    // A copy, so that asking about the same place again moves the map back to it.
    if (at) setLookAt([...at])
  }
  const placeReport = useCallback((at: [number, number]) => setLocation({ kind: "map", at }), [])

  useEffect(() => {
    loadCity().then(setCity, (error: Error) => setCityError(error.message))
    loadBuildings().then(setBuildings, (error: Error) => {
      // The buildings are only decoration, so the map is drawn without them.
      console.warn(error.message)
      setBuildings(new ArrayBuffer(0))
    })
  }, [])

  useEffect(() => {
    // A slow answer for a storm the user has already left must not replace the newer one.
    let wanted = true
    // The news comparison needs the single closure while a storm is on screen, so the two are loaded together.
    Promise.all([loadRuns(story.stormId), loadRuns(JUHI_ONLY)]).then(
      ([loaded, underpass]) => {
        if (!wanted) return
        setRuns(loaded)
        setUnderpassRuns(underpass)
      },
      (error: Error) => wanted && setStormError(error.message),
    )
    return () => {
      wanted = false
      setStormError(null)
    }
  }, [story.stormId, attempt])

  const firstScreenLoaded = city !== null && buildings !== null && runs !== null
  useEffect(() => {
    if (firstScreenLoaded) void keepForLater(city.storms.map((storm) => storm.id))
  }, [firstScreenLoaded, city])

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
  if (cityError) stage = <p className="message">{cityError} Reload the page to try again.</p>
  else if (lostMap)
    stage = (
      <p className="message">
        The browser lost its 3D graphics. The app is trying to bring the map back. If the map does not return, reload
        the page. The storm details are still on this page.
      </p>
    )
  else if (!canDrawMap)
    stage = (
      <p className="message">
        The map needs WebGL 2, which this browser has turned off or does not support. The storm details are still
        listed beside it.
      </p>
    )
  else if (city && buildings)
    stage = (
      <MapView
        key={mapBuild}
        city={city}
        buildings={buildings}
        flooded={flooded}
        run={run}
        runKey={runKey}
        playing={story.phase === "storm"}
        plannedBridge={story.fixedSpotId === PLANNED_BRIDGE_SPOT}
        raining={story.phase === "storm" && story.stormId !== JUHI_ONLY}
        covered={story.view === "duty" || story.view === "tests"}
        reports={added}
        draftAt={draftAt}
        lookAt={lookAt}
        onPick={reporting && location.kind === "map" ? placeReport : null}
        onLost={rebuildMap}
      />
    )
  else stage = <p className="message">Loading the roads of Kanpur…</p>

  return (
    <div className="app">
      <header className="bar">
        <p className="mark">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
          <span>Raasta</span>
          <span lang="hi">रास्ता</span>
        </p>
        <div className="controls">
          <label className="picker">
            <span className="word">Storm</span>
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
            className={story.phase === "normal" ? "play" : "play back"}
            type="button"
            disabled={!city}
            onClick={() => dispatch({ type: story.phase === "normal" ? "play" : "reset" })}
          >
            {story.phase === "normal" ? playLabel : "Back to normal"}
          </button>
        </div>
        <nav aria-label="Pages">
          {PAGES.map(({ view, title }) => (
            <button
              key={view}
              type="button"
              disabled={!city}
              aria-pressed={story.view === view}
              onClick={(event) => {
                openedFrom.current = event.currentTarget
                dispatch({ type: "show", view: story.view === view ? "map" : view })
              }}
            >
              {title}
            </button>
          ))}
        </nav>
        <p className="notice">Planning model, not a flood warning.</p>
      </header>
      <main className="stage">
        {stage}
        {stormError && (
          <div role="alert" className="load-error">
            <p>{stormError}</p>
            <button type="button" className="fix" onClick={tryAgain}>
              Try again
            </button>
          </div>
        )}
        {story.view === "duty" && city && storm && shownRuns && (
          <DutySheet
            stormId={storm.id}
            stormTotal={city.storms.length}
            sheet={buildDutySheet(city, shownRuns, added)}
            language={sheetLanguage}
            onLanguage={setSheetLanguage}
            onClose={closeView}
          />
        )}
        {story.view === "tests" && <TestsPage onClose={closeView} />}
      </main>
      <aside ref={panel} className="panel">
        {city && storm && !reporting && (
          <StormPanel
            city={city}
            storm={storm}
            story={story}
            runs={shownRuns}
            underpassRuns={underpassRuns}
            dispatch={dispatch}
          >
            <AskBox
              city={city}
              shownStormId={story.stormId}
              showSaved={story.phase === "normal"}
              input={questionInput}
              onAnswer={showAnswer}
            />
          </StormPanel>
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
              onClose={closeView}
            />
          </div>
        )}
      </aside>
    </div>
  )
}
