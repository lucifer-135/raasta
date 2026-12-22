import { useEffect, useRef, useState, type FormEvent } from "react"
import type { City } from "../data/types"
import { readPhoto, readReport } from "../report/client"
import { describeWater } from "../report/describe"
import { MAX_REPORT_LENGTH, matchSpot, type ReportFields } from "../report/extract"
import { locationPoint, type AddedReport, type ReportLocation } from "../report/location"
import { toPhoto } from "../report/photoFile"
import { samplePhoto, savedExamples, type SavedExample } from "../report/savedExamples"

type Props = {
  city: City
  canPick: boolean
  location: ReportLocation
  onLocation: (location: ReportLocation) => void
  added: AddedReport[]
  onAdd: (report: Omit<AddedReport, "id">) => void
  onRemove: (id: number) => void
  onClose: () => void
}

/** What the user can correct before a report is added. Inputs hold text, so an empty one means "not stated". */
type Draft = { place: string; date: string; depthCm: string }

const toDraft = ({ place, date, depthCm }: ReportFields): Draft => ({
  place: place ?? "",
  date: date ?? "",
  depthCm: depthCm === null ? "" : String(depthCm),
})
const NOTHING_READ: ReportFields = { place: null, date: null, depthCm: null }

const reasonFor = (error: unknown) => (error instanceof Error ? error.message : "The report could not be read.")

/** Reads a pasted flood report or a photo of one, lets the user correct it, and adds it to the map as a pin. */
export function ReportBox({ city, canPick, location, onLocation, added, onAdd, onRemove, onClose }: Props) {
  const [text, setText] = useState("")
  const [photo, setPhoto] = useState<string | null>(null)
  const [reading, setReading] = useState<"report" | "photo" | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState("")
  const status = useRef<HTMLParagraphElement>(null)
  const details = useRef<HTMLFormElement>(null)
  const point = locationPoint(city, location)

  // The photo and the text push the answer below the visible part of the panel.
  const hasDraft = draft !== null
  useEffect(() => {
    if (!reading && (message || hasDraft)) (hasDraft ? details : status).current?.scrollIntoView({ block: "nearest" })
  }, [reading, message, hasDraft])

  const show = (fields: ReportFields, note: string) => {
    const spotId = matchSpot(fields.place ?? "", city.spots)
    if (spotId) onLocation({ kind: "spot", spotId })
    else onLocation(canPick ? { kind: "map", at: null } : { kind: "none" })
    setDraft(toDraft(fields))
    setMessage(note)
  }

  /** Puts the text of a photo in the box. The user checks it there before anything is read from it. */
  const readText = async (picture: Blob, saved?: SavedExample) => {
    if (reading) return
    setReading("photo")
    setMessage("Reading the photo. This can take up to 25 seconds.")
    try {
      const prepared = await toPhoto(picture)
      // Only now is it certain that the photo replaces what is in the box.
      setPhoto(prepared)
      setText("")
      setDraft(null)
      onLocation({ kind: "none" })
      const found = await readPhoto(prepared)
      setText(found)
      setMessage(
        found ? "Check the text against the photo, then choose Read the report." : "No text was found in this photo.",
      )
    } catch (error) {
      if (saved) setText(saved.report)
      const next = saved ? "This is the saved text of the sample photo." : "Type the report instead, or use a saved example."
      setMessage(`${reasonFor(error)} ${next}`)
    } finally {
      setReading(null)
    }
  }

  const readSample = async () => {
    const response = await fetch(import.meta.env.BASE_URL + samplePhoto.file).catch(() => null)
    if (response?.ok) await readText(await response.blob(), samplePhoto)
    else setMessage("The sample photo could not be loaded.")
  }

  /** The details on screen belong to the report before, so they go when another one takes its place. */
  const forgetDetails = () => {
    setDraft(null)
    setMessage("")
    onLocation({ kind: "none" })
  }

  const fillExample = (example: SavedExample) => {
    forgetDetails()
    setPhoto(null)
    setText(example.report)
  }

  const read = async (event: FormEvent) => {
    event.preventDefault()
    const report = text.trim()
    if (!report || reading) return
    setReading("report")
    setMessage("Reading the report. This can take up to 25 seconds.")
    try {
      const fields = await readReport(report)
      show(fields, fields.place ? "" : "No place was found in this report.")
    } catch (error) {
      const reason = reasonFor(error)
      const example = [...savedExamples, samplePhoto].find((saved) => saved.report === report)
      if (example) show(example.fields, `${reason} This is the saved answer for this example.`)
      else show(NOTHING_READ, `${reason} Fill in the details yourself, or use a saved example.`)
    } finally {
      setReading(null)
    }
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    if (!draft || !draft.place.trim() || !point) return
    onAdd({
      place: draft.place.trim(),
      date: draft.date || null,
      depthCm: draft.depthCm ? Number(draft.depthCm) : null,
      at: point,
    })
    setText("")
    setPhoto(null)
    setDraft(null)
    onLocation({ kind: "none" })
    setMessage("Added to your list. The traffic figures are not recalculated.")
  }

  return (
    <section aria-labelledby="report-title" className="report-box">
      <button type="button" className="fix quiet" onClick={onClose}>
        Back to the storm
      </button>
      <h1 id="report-title">Add a flood report</h1>
      <p className="lead">
        Paste a report in Hindi or English, or choose a photo of one. The app reads the place, date and depth, and you
        check them before it is added.
      </p>
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = "" // so that choosing the same photo again still counts as a change
          if (file) void readText(file)
        }}
      />
      <button type="button" className="fix" disabled={reading !== null} onClick={() => photoInput.current?.click()}>
        {reading === "photo" ? "Reading the photo…" : "Choose a photo"}
      </button>
      <p className="hint">
        Hold the phone close, so that one story fills the photo. Reports and photos are sent to the Adaption reading
        service. This app does not keep them.
      </p>
      {photo && <img className="photo" src={photo} alt="The photo you chose" />}
      <form onSubmit={read}>
        <label htmlFor="report-text">Report</label>
        <textarea
          id="report-text"
          lang="hi"
          rows={5}
          maxLength={MAX_REPORT_LENGTH}
          value={text}
          disabled={reading === "photo"}
          onPaste={forgetDetails}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="fix" disabled={reading !== null || !text.trim()}>
          {reading === "report" ? "Reading…" : "Read the report"}
        </button>
      </form>
      <p ref={status} role="status" className="report-message">
        {message}
      </p>
      {draft && (
        <form ref={details} onSubmit={add} className="details">
          <h2>Check the details</h2>
          <label htmlFor="report-place">Place</label>
          <input
            id="report-place"
            required
            value={draft.place}
            onChange={(event) => setDraft({ ...draft, place: event.target.value })}
          />
          <div className="pair">
            <div>
              <label htmlFor="report-date">Date</label>
              <input
                id="report-date"
                type="date"
                value={draft.date}
                onChange={(event) => setDraft({ ...draft, date: event.target.value })}
              />
            </div>
            <div>
              <label htmlFor="report-depth">Water depth in cm</label>
              <input
                id="report-depth"
                type="number"
                min={1}
                max={1000}
                value={draft.depthCm}
                onChange={(event) => setDraft({ ...draft, depthCm: event.target.value })}
              />
            </div>
          </div>
          <LocationField city={city} canPick={canPick} location={location} onLocation={onLocation} />
          <button type="submit" className="fix" disabled={!draft.place.trim() || !point}>
            Add to your list
          </button>
        </form>
      )}
      <div className="examples">
        <p>Saved examples, written for this app:</p>
        <button type="button" className="fix quiet" disabled={reading !== null} onClick={() => void readSample()}>
          {samplePhoto.title}
        </button>
        {savedExamples.map((example) => (
          <button
            key={example.title}
            type="button"
            className="fix quiet"
            disabled={reading !== null}
            onClick={() => fillExample(example)}
          >
            {example.title}
          </button>
        ))}
      </div>
      {added.length > 0 && <AddedList added={added} onRemove={onRemove} />}
    </section>
  )
}

const ON_THE_MAP = "map"

function LocationField({ city, canPick, location, onLocation }: Pick<Props, "city" | "canPick" | "location" | "onLocation">) {
  const spots = [...city.spots].sort((a, b) => a.nameEn.localeCompare(b.nameEn))
  const choose = (value: string) => {
    if (value === "") onLocation({ kind: "none" })
    else onLocation(value === ON_THE_MAP ? { kind: "map", at: null } : { kind: "spot", spotId: value })
  }
  return (
    <>
      <label htmlFor="report-location">Position on the map</label>
      <select
        id="report-location"
        value={location.kind === "spot" ? location.spotId : location.kind === "map" ? ON_THE_MAP : ""}
        onChange={(event) => choose(event.target.value)}
      >
        <option value="">Choose a place</option>
        {canPick && <option value={ON_THE_MAP}>A point I click on the map</option>}
        {spots.map((spot) => (
          <option key={spot.id} value={spot.id}>
            {spot.nameEn}
          </option>
        ))}
      </select>
      {location.kind === "map" && (
        <p className="hint">
          {location.at ? "Click again to move the pin." : "Click the map where the water is, or choose a place above."}{" "}
          From the keyboard, move the map with the arrow keys and press Enter to put the pin in its middle.
        </p>
      )}
    </>
  )
}

function AddedList({ added, onRemove }: Pick<Props, "added" | "onRemove">) {
  return (
    <>
      <h2>Your list</h2>
      <ul className="reports added">
        {added.map((report) => (
          <li key={report.id}>
            <span className="name">
              {report.place}
              <span>{describeWater(report)}</span>
            </span>
            <button type="button" className="fix quiet" onClick={() => onRemove(report.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <p className="rule">Your list stays on this page only and is cleared when you close it.</p>
    </>
  )
}
