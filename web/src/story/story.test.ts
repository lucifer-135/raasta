import { expect, test } from "vitest"
import type { RunData, StormRuns } from "../data/types"
import { BRIDGE_STORM, JUHI_ONLY } from "./scenarios"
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

test("the duty sheet is for a whole storm, so the single closure gives way to 8 September", () => {
  const alone = storyReducer(initialStory, { type: "chooseStorm", stormId: JUHI_ONLY })
  expect(storyReducer(alone, { type: "show", view: "duty" })).toMatchObject({ stormId: BRIDGE_STORM, view: "duty" })
})

test("choosing another storm keeps the duty sheet open, except for the single closure", () => {
  const duty = storyReducer(initialStory, { type: "show", view: "duty" })
  expect(storyReducer(duty, { type: "chooseStorm", stormId: "2025-06-29" }).view).toBe("duty")
  expect(storyReducer(duty, { type: "chooseStorm", stormId: JUHI_ONLY }).view).toBe("map")
})
