import type { Language } from "../ask/question"

const inWords = (locale: string) =>
  new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
const DAY: Record<Language, Intl.DateTimeFormat> = { en: inWords("en-GB"), hi: inWords("hi-IN-u-nu-latn") }

/** A day such as "2025-09-08" in words. The id of a storm is the day it fell on. */
export const dayInWords = (day: string, language: Language): string => DAY[language].format(new Date(day))
