import type { ReactNode } from "react"

type Props = { onClose: () => void; tools?: ReactNode; children: ReactNode }

/** Holds a paper sheet over the map, which stays loaded behind it. On a phone the sheet takes the whole page. */
export function Overlay({ onClose, tools, children }: Props) {
  return (
    <div className="overlay">
      <div className="overlay-tools">
        {tools}
        <button type="button" className="fix quiet" onClick={onClose}>
          Back to the map
        </button>
      </div>
      {children}
    </div>
  )
}
