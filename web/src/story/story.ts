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
  }
}

export function currentRun(story: Story, runs: StormRuns): RunData {
  if (story.phase === "normal") return runs.normal
  if (story.fixedSpotId !== null && story.fixedSpotId in runs.fixes) return runs.fixes[story.fixedSpotId]
  return runs.storm
}
