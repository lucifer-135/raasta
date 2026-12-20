import { useEffect, useMemo, useReducer, useState } from "react"
import { loadCity } from "./data/load"
import type { City, Storm } from "./data/types"
import { MapView } from "./map/MapView"
import { initialStory, storyReducer } from "./story/story"

const hasWebGL2 = () => document.createElement("canvas").getContext("webgl2") !== null

export default function App() {
  const [story, dispatch] = useReducer(storyReducer, initialStory)
  const [city, setCity] = useState<City | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const canDrawMap = useMemo(hasWebGL2, [])

  useEffect(() => {
    loadCity().then(setCity, (error: Error) => setLoadError(error.message))
  }, [])

  const storm = city?.storms.find((s) => s.id === story.stormId)
  const flooded = useMemo(() => (story.phase === "storm" && storm ? storm.reports : []), [story.phase, storm])
  const runKey = `${story.stormId}/${story.phase}/${story.fixedSpotId ?? "none"}`

  let stage
  if (loadError) stage = <p className="message">{loadError} Reload the page to try again.</p>
  else if (!canDrawMap)
    stage = (
      <p className="message">
        The map needs WebGL 2, which this browser has turned off or does not support. The storm details are still
        listed beside it.
      </p>
    )
  else if (city) stage = <MapView city={city} flooded={flooded} runKey={runKey} />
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
            {city?.storms.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <button
          className="play"
          type="button"
          disabled={!city}
          onClick={() => dispatch({ type: story.phase === "normal" ? "play" : "reset" })}
        >
          {story.phase === "normal" ? "Play the storm" : "Back to normal"}
        </button>
        <p className="notice">Planning model, not a flood warning.</p>
      </header>
      <main className="stage">{stage}</main>
      <aside className="panel">
        {city && storm && <StormPanel city={city} storm={storm} played={story.phase === "storm"} />}
      </aside>
    </div>
  )
}

function StormPanel({ city, storm, played }: { city: City; storm: Storm; played: boolean }) {
  const spots = new Map(city.spots.map((spot) => [spot.id, spot]))
  const reports = [...storm.reports].sort((a, b) => Number(b.closed) - Number(a.closed))
  const closed = reports.filter((r) => r.closed).length
  const places = (count: number) => `${count} ${count === 1 ? "place" : "places"}`
  return (
    <section aria-labelledby="storm-title">
      <h1 id="storm-title">{storm.title}</h1>
      <p className="lead">
        {played
          ? `${places(closed)} closed and ${places(reports.length - closed)} slowed, as the news reported them.`
          : "Traffic on a dry day. Play the storm to close and slow the roads the news reported."}
      </p>
      <h2>Roads reported under water</h2>
      <ul className="reports">
        {reports.map((report) => {
          const spot = spots.get(report.spotId)
          if (!spot) return null
          return (
            <li key={report.spotId} data-state={report.closed ? "closed" : "slowed"}>
              <span className="state">{report.closed ? "Closed" : "Slowed"}</span>
              <span className="name">
                {spot.nameEn}
                <span lang="hi">{spot.nameHi}</span>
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
