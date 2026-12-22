import type { Question } from "./question"

const anything: Question = { language: "en", topic: "other", stormId: null, spotId: null, bridgeId: null }

/** These carry what they are about, so they are answered with no network connection. */
export const savedQuestions: { text: string; question: Question }[] = [
  {
    text: "जूही खलवा बंद हो तो ट्रैफिक किधर जाता है?",
    question: { ...anything, language: "hi", topic: "traffic", stormId: "juhi-only", spotId: "juhi-khalwa" },
  },
  { text: "How much longer do trips take in this storm?", question: { ...anything, topic: "trip" } },
  { text: "फजलगंज में कितनी बार पानी भरा?", question: { ...anything, language: "hi", topic: "place", spotId: "fazalganj" } },
  { text: "What should the city fix first?", question: { ...anything, topic: "repair" } },
]
