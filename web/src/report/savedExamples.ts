import type { ReportFields } from "./extract"

/**
 * Reports written for this app, not taken from any news site. Their answers were written by hand,
 * so the box can still be shown when the reading service or the network is down.
 */
export const savedExamples: { title: string; report: string; fields: ReportFields }[] = [
  {
    title: "Underpass, depth in feet",
    report: "जूही खलवा पुल के नीचे ढाई फीट पानी जमा है। बाइक और ऑटो फंस रहे हैं, लोग लौट रहे हैं।",
    fields: { place: "जूही खलवा पुल", date: null, depthCm: 76 },
  },
  {
    title: "Main road, full date",
    report: "5 जुलाई 2025 की शाम वीआईपी रोड पर 45 सेमी पानी था। दोनों तरफ गाड़ियों की लंबी कतार लगी रही।",
    fields: { place: "वीआईपी रोड", date: "2025-07-05", depthCm: 45 },
  },
  {
    title: "Place not on the list",
    report: "तिलक नगर में सुबह से एक फुट पानी भरा है और नाली चोक है। कृपया पंप भेजें।",
    fields: { place: "तिलक नगर", date: null, depthCm: 30 },
  },
]
