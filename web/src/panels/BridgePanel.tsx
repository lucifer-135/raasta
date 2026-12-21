import type { ReactNode } from "react"
import type { BridgeRow } from "./verdicts"

type Props = { title: string; rows: BridgeRow[]; withNews: boolean; children: ReactNode }

/** Which bridges gain traffic according to the model and, where a report names bridges, whether it agrees. */
export function BridgePanel({ title, rows, withNews, children }: Props) {
  return (
    <>
      <h2>{title}</h2>
      <p className="note">{children}</p>
      <table className={withNews ? "bridges compared" : "bridges"} aria-label={title}>
        <thead>
          <tr>
            <th scope="col">Bridge</th>
            <th scope="col">Model</th>
            {withNews && <th scope="col">Reported jammed</th>}
            {withNews && <th scope="col">Result</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, name, verdict }) => (
            <tr key={id} data-match={verdict.match}>
              <th scope="row">{name}</th>
              <td>{verdict.model}</td>
              {withNews && <td>{verdict.news}</td>}
              {withNews && <td className="match">{verdict.match}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
