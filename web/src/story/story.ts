import type { RunData, StormRuns } from "../data/types"
import { BRIDGE_STORM, JUHI_ONLY } from "./scenarios"

export type Story = {
  stormId: string
  phase: "normal" | "storm"
  fixedSpotId: string | null
  view: "map" | "report" | "duty" | "tests"
}

export type StoryAction =
  | { type: "play" }
  | { type: "reset" }
  | { type: "chooseStorm"; stormId: string }
  | { type: "fix"; spotId: string }
  | { type: "undoFix" }
  | { type: "show"; view: Story["view"] }
  | { type: "answer"; stormId: string | null; view: Story["view"] | null }

// 8 September 2025 opens the app because it is the storm whose news report names the bridges.
export const initialStory: Story = { stormId: BRIDGE_STORM, phase: "normal", fixedSpotId: null, view: "map" }

export function storyReducer(story: Story, action: StoryAction): Story {
  switch (action.type) {
    case "play":
      return { ...story, phase: "storm", view: "map" }
    case "reset":
      return { ...story, phase: "normal", fixedSpotId: null }
    case "chooseStorm": {
      const view = story.view === "duty" && action.stormId !== JUHI_ONLY ? "duty" : "map"
      return { ...story, stormId: action.stormId, phase: "normal", fixedSpotId: null, view }
    }
    case "fix":
      // A repair only means something once the roads have flooded.
      return story.phase === "storm" ? { ...story, fixedSpotId: action.spotId } : story
    case "undoFix":
      return { ...story, fixedSpotId: null }
    case "show":
      // The sheet plans for a whole storm, so the single closure gives way to the storm it comes from.
      if (action.view === "duty" && story.stormId === JUHI_ONLY) return { ...initialStory, view: "duty" }
      return { ...story, view: action.view }
    case "answer": {
      const { stormId, view } = action
      const about = stormId && stormId !== story.stormId ? storyReducer(story, { type: "chooseStorm", stormId }) : story
      if (view === null) return about
      return storyReducer(about, stormId && view === "map" ? { type: "play" } : { type: "show", view })
    }
  }
}

/** Whether the user has gone somewhere else since `before`, so that an answer from then would pull them back. */
export const movedOn = (before: Story, now: Story): boolean =>
  now.stormId !== before.stormId || now.view !== before.view || (before.phase === "storm" && now.phase === "normal")

export function currentRun(story: Story, runs: StormRuns): RunData {
  if (story.phase === "normal") return runs.normal
  if (story.fixedSpotId !== null && story.fixedSpotId in runs.fixes) return runs.fixes[story.fixedSpotId]
  return runs.storm
}
