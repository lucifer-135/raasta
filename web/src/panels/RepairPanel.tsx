import type { Dispatch } from "react"
import type { City, StormRuns } from "../data/types"
import { PLANNED_BRIDGE_SPOT } from "../map/bridges"
import type { Story, StoryAction } from "../story/story"
import type { TripChange, repairVerdict } from "./verdicts"

/** The average trip before and after. It stays in view, so a fix pressed further down still shows its effect. */
export function TripTime({ change }: { change: TripChange }) {
  const { dry, storm, fixed, sentence } = change
  return (
    <div className="trip">
      <h2>Average trip across the city</h2>
      <dl>
        <Figure label="Dry day" name="dry" minutes={dry} />
        <Figure label="Flooded" name="storm" minutes={storm} />
        {fixed !== null && <Figure label="After the fix" name="fixed" minutes={fixed} />}
      </dl>
      <p role="status">
        {sentence}
        {fixed !== null && " The model has no road capacity, so it cannot judge a wider bridge."}
      </p>
    </div>
  )
}

function Figure({ label, name, minutes }: { label: string; name: string; minutes: number }) {
  return (
    <div data-figure={name}>
      <dt>{label}</dt>
      <dd>
        {minutes.toFixed(1)} <small>min</small>
      </dd>
    </div>
  )
}

type RepairPanelProps = {
  city: City
  runs: StormRuns
  verdict: ReturnType<typeof repairVerdict>
  story: Story
  dispatch: Dispatch<StoryAction>
}

/** Names the one repair that all four settings put first, or says that none stands out. */
export function RepairPanel({ city, runs, verdict, story, dispatch }: RepairPanelProps) {
  const spot = city.spots.find((s) => s.id === verdict.first)
  const saved = runs.repairs.find((repair) => repair.spotId === verdict.first)?.saved
  return (
    <>
      <h2>What to fix first</h2>
      {spot && saved ? (
        <div className="first-repair">
          <p className="name">
            <strong>{spot.nameEn}</strong>
            <span lang="hi">{spot.nameHi}</span>
          </p>
          <FixButton spotId={spot.id} fixed={story.fixedSpotId === spot.id} dispatch={dispatch} />
          <p>
            It takes {Math.min(...saved).toFixed(1)} to {Math.max(...saved).toFixed(1)} minutes off the average trip,
            more than any other single place in all four traffic settings. The other {verdict.undecided.length} are too
            close to call.
          </p>
        </div>
      ) : (
        <p>
          Too close to call. The four traffic settings put different places first, so the model names no single repair.
          You can still try each one below.
        </p>
      )}
    </>
  )
}

type FixButtonProps = { spotId: string; fixed: boolean; dispatch: Dispatch<StoryAction>; quiet?: boolean }

export function FixButton({ spotId, fixed, dispatch, quiet = false }: FixButtonProps) {
  let text = "Fix this spot"
  if (fixed) text = "Undo the fix"
  else if (spotId === PLANNED_BRIDGE_SPOT) text = "Open the planned bridge"
  return (
    <button
      type="button"
      className={quiet ? "fix quiet" : "fix"}
      onClick={() => dispatch(fixed ? { type: "undoFix" } : { type: "fix", spotId })}
    >
      {text}
    </button>
  )
}
