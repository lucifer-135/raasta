import type { Question, Topic } from "./question"

type Part = "stormId" | "spotId" | "bridgeId"

/** The parts compared for each topic. The place in a traffic or trip question is not, and the test page says so. */
const USED: Record<Topic, Part[]> = {
  traffic: ["stormId"],
  bridge: ["stormId", "bridgeId"],
  place: ["stormId", "spotId"],
  trip: ["stormId"],
  repair: ["stormId"],
  duty: ["stormId"],
  live: ["spotId"],
  tests: [],
  other: [],
}

/** Whether the app would give the answer that the label asks for. */
export const isRight = (read: Question | null, label: Question): boolean =>
  read !== null &&
  read.topic === label.topic &&
  read.language === label.language &&
  USED[label.topic].every((part) => read[part] === label[part])
