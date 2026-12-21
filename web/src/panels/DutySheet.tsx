import { useId, type ReactNode } from "react"
import { describeWater } from "../report/describe"
import type { DutySheetData } from "./dutyContent"

// With this many added reports the sheet still prints on one page.
const MOST_ADDED = 6

type Props = { stormTitle: string; stormTotal: number; sheet: DutySheetData; onClose: () => void }

/** One page for the zonal engineer and the traffic police. The rest of the app is hidden in print. */
export function DutySheet({ stormTitle, stormTotal, sheet, onClose }: Props) {
  const { pumpFirst, pumpNext, staffBridges, added, sources } = sheet
  return (
    <div className="duty">
      <div className="duty-tools">
        <button type="button" className="fix" onClick={() => window.print()}>
          Print
        </button>
        <button type="button" className="fix quiet" onClick={onClose}>
          Back to the map
        </button>
      </div>
      <article aria-labelledby="duty-title" className="sheet">
        <header>
          <div>
            <h1 id="duty-title">Duty sheet</h1>
            <p>For a storm like {stormTitle}, Kanpur</p>
          </div>
          <p className="notice">Planning model, not a flood warning.</p>
        </header>

        <Section title="Pump first">
          {pumpFirst ? (
            <>
              <p className="first">
                {pumpFirst.nameEn} <span lang="hi">{pumpFirst.nameHi}</span>
              </p>
              <p>
                Keeping this place open saves the city more travel time than any other single place, in all four traffic
                settings of the model. It flooded in {pumpFirst.stormCount} of the {stormTotal} storms.
              </p>
            </>
          ) : (
            <p>
              Too close to call. The four traffic settings put different places first, so work from the list of places
              that flood most often.
            </p>
          )}
        </Section>

        <div className="columns">
          <Section title={`Flooded most often in the ${stormTotal === 5 ? "five" : stormTotal} storms`}>
            <ul className="tasks">
              {pumpNext.map((spot) => (
                <li key={spot.nameEn}>
                  <span>
                    {spot.nameEn}
                    <span lang="hi">{spot.nameHi}</span>
                  </span>
                  <span className="count">
                    {spot.stormCount} of {stormTotal}
                  </span>
                </li>
              ))}
            </ul>
            <p className="rule">A count of news reports in 2025, not a ranking by the model.</p>
          </Section>
          <Section title="Bridges that need traffic staff">
            <ul className="tasks">
              {staffBridges.map((bridge) => (
                <li key={bridge.name}>
                  <span>
                    {bridge.name}
                    <span>{bridge.reason}.</span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        {added.length > 0 && (
          <Section title="Reports added by hand">
            <ul className="tasks">
              {added.slice(-MOST_ADDED).map((report, i) => (
                <li key={i}>
                  <span>{report.place}</span>
                  <span className="count">{describeWater(report)}</span>
                </li>
              ))}
            </ul>
            {added.length > MOST_ADDED && (
              <p className="rule">
                {added.length - MOST_ADDED} more {added.length - MOST_ADDED === 1 ? "report is" : "reports are"} in your
                list on screen.
              </p>
            )}
          </Section>
        )}

        <Section title="Sources">
          <ul className="sources">
            {sources.map(({ storm, url }) => (
              <li key={url}>
                {storm}: <a href={url}>{url.replace(/^https:\/\/(www\.)?/, "")}</a>
              </li>
            ))}
          </ul>
          <p className="rule">
            Roads © OpenStreetMap contributors. Made with Raasta, a student project. Not issued by Kanpur Nagar Nigam.
          </p>
        </Section>
      </article>
    </div>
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
