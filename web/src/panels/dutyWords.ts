import type { Language } from "../ask/question"

type DutyWords = {
  title: string
  forStorm: (date: string) => string
  notice: string
  pumpFirst: string
  pumpReason: (times: number, storms: number) => string
  undecided: string
  often: (storms: number) => string
  count: (times: number, storms: number) => string
  countNote: string
  staff: string
  gains: string
  jammed: (date: string) => string
  added: string
  more: (count: number) => string
  sources: string
  credit: string
}

/** The text of the duty sheet. Both languages state the same facts. */
export const DUTY_WORDS: Record<Language, DutyWords> = {
  en: {
    title: "Duty sheet",
    forStorm: (date) => `For a storm like ${date}, Kanpur`,
    notice: "Planning model, not a flood warning.",
    pumpFirst: "Pump first",
    pumpReason: (times, storms) =>
      "Keeping this place open saves the city more travel time than any other single place, in all four traffic " +
      `settings of the model. It flooded in ${times} of the ${storms} storms.`,
    undecided:
      "Too close to call. The four traffic settings put different places first, so work from the list of places that " +
      "flood most often.",
    often: (storms) => `Flooded most often in the ${storms} storms`,
    count: (times, storms) => `${times} of ${storms}`,
    countNote: "A count of news reports in 2025, not a ranking by the model.",
    staff: "Bridges that need traffic staff",
    gains: "Gains traffic in all four traffic settings.",
    jammed: (date) => `Reported jammed on ${date}.`,
    added: "Reports added by hand",
    more: (count) => `${count} more ${count === 1 ? "report is" : "reports are"} in your list on screen.`,
    sources: "Sources",
    credit: "Roads © OpenStreetMap contributors. Made with Raasta, a student project. Not issued by Kanpur Nagar Nigam.",
  },
  hi: {
    title: "ड्यूटी शीट",
    forStorm: (date) => `${date} जैसी बारिश के लिए, कानपुर`,
    notice: "यह योजना मॉडल है, बाढ़ की चेतावनी नहीं।",
    pumpFirst: "सबसे पहले पंप यहाँ लगाएँ",
    pumpReason: (times, storms) =>
      "मॉडल की चारों ट्रैफिक सेटिंग में, इस जगह को खुला रखने से शहर के सफर का समय किसी भी दूसरी एक जगह से ज़्यादा बचता है। " +
      `${storms} में से ${times} बारिशों में यहाँ पानी भरा।`,
    undecided:
      "कुछ पक्का नहीं कहा जा सकता। चारों ट्रैफिक सेटिंग अलग-अलग जगह को पहले रखती हैं, इसलिए सबसे ज़्यादा बार डूबी जगहों की सूची से काम करें।",
    often: (storms) => `${storms} बारिशों में सबसे ज़्यादा बार डूबी जगहें`,
    count: (times, storms) => `${storms} में से ${times}`,
    countNote: "यह 2025 की खबरों की गिनती है, मॉडल की रैंकिंग नहीं।",
    staff: "इन पुलों पर ट्रैफिक पुलिस चाहिए",
    gains: "चारों ट्रैफिक सेटिंग में यहाँ ट्रैफिक बढ़ता है।",
    jammed: (date) => `${date} को यहाँ जाम की खबर थी।`,
    added: "हाथ से जोड़ी गई रिपोर्ट",
    more: (count) => `${count} और रिपोर्ट स्क्रीन पर आपकी सूची में हैं।`,
    sources: "स्रोत",
    credit: "सड़कों का डेटा © OpenStreetMap। यह शीट रास्ता से बनी है, जो एक छात्र परियोजना है। इसे कानपुर नगर निगम ने जारी नहीं किया है।",
  },
}
