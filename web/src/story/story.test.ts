import { expect, test } from "vitest"
import type { RunData, StormRuns } from "../data/types"
import { currentRun, initialStory, storyReducer } from "./story"

const run = (meanMinutes: number): RunData => ({ flow: [], delay: [], meanMinutes, trips: [] })
const runs: StormRuns = {
  stormId: "2025-09-08",
  normal: run(35),
  storm: run(38),
  fixes: { "juhi-khalwa": run(37) },
  bridges: [],
  repairs: [],
}
const played = storyReducer(initialStory, { type: "play" })

test("fix does nothing before the storm is played", () => {
  expect(storyReducer(initialStory, { type: "fix", spotId: "juhi-khalwa" })).toEqual(initialStory)
})

test("choosing another storm clears the fix and returns to normal", () => {
  const fixed = storyReducer(played, { type: "fix", spotId: "juhi-khalwa" })
  const next = storyReducer(fixed, { type: "chooseStorm", stormId: "2025-08-04" })
  expect(next).toMatchObject({ stormId: "2025-08-04", phase: "normal", fixedSpotId: null })
})

test("reset returns to normal and clears the fix", () => {
  const fixed = storyReducer(played, { type: "fix", spotId: "juhi-khalwa" })
  expect(storyReducer(fixed, { type: "reset" })).toMatchObject({ phase: "normal", fixedSpotId: null })
})

test("currentRun returns the fixed run only while a fix is set", () => {
  const fixed = storyReducer(played, { type: "fix", spotId: "juhi-khalwa" })
  expect(currentRun(initialStory, runs).meanMinutes).toBe(35)
  expect(currentRun(played, runs).meanMinutes).toBe(38)
  expect(currentRun(fixed, runs).meanMinutes).toBe(37)
  expect(currentRun(storyReducer(fixed, { type: "undoFix" }), runs).meanMinutes).toBe(38)
})

test("show changes only the view", () => {
  expect(storyReducer(played, { type: "show", view: "tests" })).toEqual({ ...played, view: "tests" })
})

test("playing or choosing a storm brings its findings back into view", () => {
  const reporting = storyReducer(initialStory, { type: "show", view: "report" })
  expect(storyReducer(reporting, { type: "play" }).view).toBe("map")
  expect(storyReducer(reporting, { type: "chooseStorm", stormId: "2025-08-04" }).view).toBe("map")
})
