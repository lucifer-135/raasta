import { useId, type ReactNode } from "react"
import type { Language } from "../ask/question"
import { describeWater } from "../report/describe"
import { dayInWords } from "../story/dates"
import { BRIDGE_STORM } from "../story/scenarios"
import type { DutySheetData } from "./dutyContent"
import { DUTY_WORDS } from "./dutyWords"
import { Overlay } from "./Overlay"

// With this many added reports the sheet still prints on one page.
const MOST_ADDED = 6

type Props = {
  stormId: string
  stormTotal: number
  sheet: DutySheetData
  language: Language
  onLanguage: (language: Language) => void
  onClose: () => void
}

/** One page for the zonal engineer and the traffic police. The rest of the app is hidden in print. */
export function DutySheet({ stormId, stormTotal, sheet, language, onLanguage, onClose }: Props) {
  const { pumpFirst, pumpNext, staffBridges, added, sources } = sheet
  const words = DUTY_WORDS[language]
  const day = (id: string) => dayInWords(id, language)
  // The other script stands below each name, because staff and maps do not always use the same one.
  const names = (en: string, hi: string) => (language === "hi" ? { main: hi, below: en } : { main: en, below: hi })
  const other = language === "hi" ? "en" : "hi"
  return (
    <Overlay
      onClose={onClose}
      tools={
        <>
          <button type="button" className="fix" onClick={() => window.print()}>
            Print
          </button>
          <button type="button" lang={other} onClick={() => onLanguage(other)}>
            {other === "hi" ? "हिंदी में" : "In English"}
          </button>
        </>
      }
    >
      <article aria-labelledby="duty-title" className="sheet" lang={language}>
        <header>
          <div>
            <h1 id="duty-title">{words.title}</h1>
            <p>{words.forStorm(day(stormId))}</p>
          </div>
          <p className="notice">{words.notice}</p>
        </header>

        <Section title={words.pumpFirst}>
          {pumpFirst ? (
            <>
              <p className="first">
                {names(pumpFirst.nameEn, pumpFirst.nameHi).main}{" "}
                <span lang={other}>{names(pumpFirst.nameEn, pumpFirst.nameHi).below}</span>
              </p>
              <p>{words.pumpReason(pumpFirst.stormCount, stormTotal)}</p>
            </>
          ) : (
            <p>{words.undecided}</p>
          )}
        </Section>

        <div className="columns">
          <Section title={words.often(stormTotal)}>
            <ul className="tasks">
              {pumpNext.map((spot) => (
                <li key={spot.nameEn}>
                  <span>
                    {names(spot.nameEn, spot.nameHi).main}
                    <span lang={other}>{names(spot.nameEn, spot.nameHi).below}</span>
                  </span>
                  <span className="count">{words.count(spot.stormCount, stormTotal)}</span>
                </li>
              ))}
            </ul>
            <p className="rule">{words.countNote}</p>
          </Section>
          <Section title={words.staff}>
            <ul className="tasks">
              {staffBridges.map(({ name, nameHi, gainsTraffic, reportedJammed }) => (
                <li key={name}>
                  <span>
                    {language === "hi" ? nameHi : name}
                    <span>
                      {gainsTraffic && words.gains} {reportedJammed && words.jammed(day(BRIDGE_STORM))}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        {added.length > 0 && (
          <Section title={words.added}>
            <ul className="tasks">
              {added.slice(-MOST_ADDED).map((report, i) => (
                <li key={i}>
                  <span>{report.place}</span>
                  <span className="count">{describeWater(report, language)}</span>
                </li>
              ))}
            </ul>
            {added.length > MOST_ADDED && <p className="rule">{words.more(added.length - MOST_ADDED)}</p>}
          </Section>
        )}

        <Section title={words.sources}>
          <ul className="sources">
            {sources.map(({ stormId: id, url }) => (
              <li key={url}>
                {day(id)}: <a href={url}>{url.replace(/^https:\/\/(www\.)?/, "")}</a>
              </li>
            ))}
          </ul>
          <p className="rule">{words.credit}</p>
        </Section>
      </article>
    </Overlay>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}
