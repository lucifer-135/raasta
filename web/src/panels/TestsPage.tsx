import { useEffect, useId, useState } from "react"
import { loadChecks } from "../data/load"
import { Overlay } from "./Overlay"
import { testResults, type TestResult } from "./testResults"

const DETOUR_SOURCE =
  "https://www.amritvichar.com/uttar-pradesh/kanpur/kanpur-news--no-one-will-drown-in-the-waterlogging-at-juhi-khalwa-bridge-anymore--a-railway-bridge-will-be-built/article-585218"

/** Every check that was run on the model and the report reader, with the misses, and what the model leaves out. */
export function TestsPage({ onClose }: { onClose: () => void }) {
  const [results, setResults] = useState<TestResult[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadChecks().then(
      ([checks, hindi]) => setResults(testResults(checks, hindi)),
      (reason: Error) => setError(reason.message),
    )
  }, [])

  const passed = results?.filter((result) => result.passed).length ?? 0
  return (
    <Overlay onClose={onClose}>
      <article aria-labelledby="tests-title" className="sheet tests">
        <header>
          <h1 id="tests-title">How we tested</h1>
          <p className="notice">Planning model, not a flood warning.</p>
        </header>
        {error && <p role="alert">{error} Close this page and open it again.</p>}
        {!error && !results && <p>Loading the test results…</p>}
        {results && (
          <p className="summary">
            {passed} of {results.length} checks passed.{passed < results.length && " Missed checks come first."}
          </p>
        )}
        {results?.map((result) => (
          <CheckResult key={result.id} {...result} />
        ))}
        <Limits />
      </article>
    </Overlay>
  )
}

function CheckResult({ claim, method, target, result, passed, notes }: TestResult) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="check" data-passed={passed}>
      <p className="outcome">{passed ? "Passed" : "Missed"}</p>
      <div>
        <h2 id={id}>{claim}</h2>
        <dl>
          <dt>Test</dt>
          <dd>{method}</dd>
          <dt>Target</dt>
          <dd>{target}</dd>
          <dt>Result</dt>
          <dd className="found">{result}</dd>
        </dl>
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </div>
    </section>
  )
}

function Limits() {
  return (
    <>
      <section aria-labelledby="limits-title" className="limits">
        <h2 id="limits-title">Where the model falls short</h2>
        <ul>
          <li>
            <strong>Its way round is too short.</strong> The model adds about 2 km when Juhi Khalwa closes.{" "}
            <a href={DETOUR_SOURCE} target="_blank" rel="noreferrer">
              Amrit Vichar
            </a>{" "}
            reports a trip of 5 to 6 km. The paper may mean the whole trip.
          </li>
          <li>
            <strong>The traffic counts are old.</strong> They were read from a chart in an undated draft plan, probably
            from about 2010.
          </li>
          <li>
            <strong>Roads never fill up.</strong> The model has no road capacity, so it cannot judge a wider road or a
            second bridge beside an old one.
          </li>
          <li>
            <strong>One-way rules are left out.</strong> Traffic in the model may use every road in both directions.
          </li>
        </ul>
      </section>
      <section aria-labelledby="settings-title" className="limits">
        <h2 id="settings-title">What the four traffic settings are</h2>
        <p>
          They are four versions of the same model. They differ in how far people travel, how strongly the city centre
          draws them, how much through traffic there is and how widely drivers spread over other routes. The app states a
          finding only when all four agree.
        </p>
      </section>
    </>
  )
}
