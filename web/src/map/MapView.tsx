import { AttributionControl, Map, Marker, NavigationControl, setWorkerUrl, type MapMouseEvent, type PointLike } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import { useEffect, useRef, useState } from "react"
import type { City, Report, RunData } from "../data/types"
import { middlePoint, toLngLat, toMetres } from "./geometry"
import { PLANNED_BRIDGE_SPOT } from "./bridges"
import { MAX_MINUTES } from "./hills"
import { arrange } from "./labels"
import { SceneLayer } from "./SceneLayer"
import { ATTRIBUTION, makeStyle } from "./style"

// MapLibre looks for its worker beside its own module, but the bundle moves MapLibre into the
// app's file and leaves the worker behind. Without this the map never finishes loading.
setWorkerUrl(workerUrl)

// Between Govindnagar and Naya flyovers, so Juhi Khalwa and the three reported bridges start in view.
const START_CENTRE: [number, number] = [80.326, 26.451]
const START_ZOOM = 13.3
// On a phone the same bridges have to fit a map about a third as wide.
const PHONE_WIDTH = 500
const PHONE_START_ZOOM = 12.35
// Slowed spots are many; their labels appear only once the map is close enough to separate them.
const SLOWED_LABEL_ZOOM = 13.8
// Close enough to read the labels around a place the user asked about.
const LOOK_ZOOM = 14.4
const DRY_VIEW = { pitch: 45, bearing: 0 }
const STORM_VIEW = { pitch: 62, bearing: -18 }

const BOUNDS: [[number, number], [number, number]] = [
  [80.17, 26.34],
  [80.47, 26.58],
]
// From here the whole city is in view, and further out the drawing ends in empty ground.
const CITY_ZOOM = 11.6
const PHONE_CITY_ZOOM = 11.1

// The post lifts a label off the road it names. Its length is also in the style sheet, for the first frame.
const LABELS = {
  closed: { className: "spot-label closed", rank: 0, post: 104, phonePost: 92 },
  draft: { className: "spot-label reported", rank: 1, post: 64, phonePost: 64 },
  planned: { className: "bridge-label planned", rank: 2, post: 56, phonePost: 40 },
  underpass: { className: "bridge-label underpass", rank: 3, post: 64, phonePost: 64 },
  bridge: { className: "bridge-label", rank: 4, post: 32, phonePost: 32 },
  reported: { className: "spot-label reported", rank: 5, post: 64, phonePost: 64 },
  slowed: { className: "spot-label slowed", rank: 6, post: 32, phonePost: 32 },
}

/** The map cannot leave its bounds, so a wide window reaches the end before CITY_ZOOM. */
const furthestZoom = (width: number, onPhone: boolean) =>
  Math.max(onPhone ? PHONE_CITY_ZOOM : CITY_ZOOM, Math.log2((width * 360) / (512 * (BOUNDS[1][0] - BOUNDS[0][0]))) + 0.01)

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

type Props = {
  city: City
  buildings: ArrayBuffer
  flooded: Report[]
  run: RunData | null
  runKey: string
  playing: boolean
  plannedBridge: boolean
  raining: boolean
  /** A sheet lies over the map. */
  covered: boolean
  /** Reports the user added, and the one still being checked. */
  reports: { place: string; at: [number, number] }[]
  draftAt: [number, number] | null
  /** The place an answer is about. A new value moves the map there once. */
  lookAt: [number, number] | null
  /** Set while a click on the map should place a report. */
  onPick: ((at: [number, number]) => void) | null
  /** The browser took the graphics context away, and this map cannot draw again. */
  onLost: () => void
}
/** A label and the place it belongs to, in pipeline metres. Labels with a low rank keep their place in a crowd. */
type Pin = { marker: Marker; at: [number, number]; rank: number; offset: [number, number]; post: number; shown: string }
type LabelKind = keyof typeof LABELS

/**
 * Holds the map: MapLibre moves the camera and carries the labels, SceneLayer draws the city.
 * Labels are HTML, so no font service is needed. `data-run` names the run on screen.
 */
export function MapView({
  city,
  buildings,
  flooded,
  run,
  runKey,
  playing,
  plannedBridge,
  raining,
  covered,
  reports,
  draftAt,
  lookAt,
  onPick,
  onLost,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState<{ map: Map; layer: SceneLayer } | null>(null)
  const shownStorm = useRef<string | null>(null)
  const lookedAt = useRef<[number, number] | null>(null)
  const pins = useRef(new Set<Pin>())
  // On a phone the open key would cover most of the map, and the zoom buttons would cover the labels.
  const [startsOnPhone] = useState(() => window.innerWidth <= PHONE_WIDTH)

  useEffect(() => {
    if (!container.current) return
    const created = new Map({
      container: container.current,
      style: makeStyle(),
      center: START_CENTRE,
      zoom: startsOnPhone ? PHONE_START_ZOOM : START_ZOOM,
      minZoom: furthestZoom(container.current.clientWidth, startsOnPhone),
      maxZoom: 17,
      maxPitch: 70,
      // Phones have up to three times as many pixels as anyone can tell apart in a moving picture.
      pixelRatio: Math.min(window.devicePixelRatio, 2),
      ...DRY_VIEW,
      maxBounds: BOUNDS,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    })
    created.addControl(new AttributionControl({ compact: false, customAttribution: ATTRIBUTION }), "bottom-right")
    created.addControl(new NavigationControl({ visualizePitch: true }), startsOnPhone ? "bottom-right" : "top-right")
    const showSlowedLabels = () =>
      container.current?.classList.toggle("zoomed-in", created.getZoom() >= SLOWED_LABEL_ZOOM)
    created.on("zoom", showSlowedLabels)
    created.on("resize", () => created.setMinZoom(furthestZoom(created.getContainer().clientWidth, startsOnPhone)))
    created.on("webglcontextlost", onLost)
    created.on("load", () => {
      const layer = new SceneLayer(city, buildings, prefersReducedMotion())
      created.addLayer(layer)
      // MapLibre places labels on the flat map; this moves them up onto the hills and bridges.
      created.on("render", () => {
        for (const pin of pins.current) pin.offset = layer.offsetOnScreen(...pin.at).map(Math.round) as [number, number]
        placeLabels(created, [...pins.current])
      })
      showSlowedLabels()
      setReady({ map: created, layer })
    })
    const bridgePins = city.bridges.filter((b) => b.reportedAs).map((b) => addPin(created, "bridge", b.at, b.name))
    bridgePins.forEach((pin) => pins.current.add(pin))
    return () => {
      setReady(null)
      shownStorm.current = null
      pins.current.clear()
      created.remove()
    }
  }, [city, buildings, startsOnPhone, onLost])

  useEffect(() => {
    if (!ready || !run) return
    const storm = runKey.split("/")[0]
    // A new storm has different sample trips, so blending from the old ones would mean nothing.
    ready.layer.show(run, shownStorm.current !== storm)
    shownStorm.current = storm
    if (container.current) container.current.dataset.run = runKey
  }, [ready, run, runKey])

  useEffect(() => ready?.layer.setCovered(covered), [ready, covered])

  useEffect(() => {
    if (ready) return letCompassSwitchViews(ready.map, playing ? STORM_VIEW : DRY_VIEW)
  }, [ready, playing])

  useEffect(() => {
    if (!ready) return
    const target = lookAt === lookedAt.current ? null : lookAt
    lookedAt.current = lookAt
    // A storm that plays out of view would look like a button that does nothing.
    const outOfView = playing && !target && !ready.map.getBounds().contains(START_CENTRE)
    ready.map.easeTo({
      ...(playing ? STORM_VIEW : DRY_VIEW),
      ...(target && { center: toLngLat(...target), zoom: LOOK_ZOOM }),
      ...(outOfView && { center: START_CENTRE, zoom: startsOnPhone ? PHONE_START_ZOOM : START_ZOOM }),
      duration: prefersReducedMotion() ? 0 : 1800,
    })
  }, [ready, playing, lookAt, startsOnPhone])

  useEffect(() => {
    if (!ready) return
    ready.layer.setPlannedBridge(plannedBridge)
    const spot = city.spots.find((s) => s.id === PLANNED_BRIDGE_SPOT)
    if (!plannedBridge || !spot) return
    return keepPins(pins.current, [addPin(ready.map, "planned", middlePoint(spot.lines), "Planned bridge")])
  }, [ready, city, plannedBridge])

  useEffect(() => {
    if (!ready) return
    ready.layer.setFlooded(flooded, raining)
    const added = flooded.flatMap((report) => {
      const spot = city.spots.find((s) => s.id === report.spotId)
      if (!spot) return []
      const state: LabelKind = report.closed ? "closed" : "slowed"
      const word = report.closed ? "Closed" : "Slowed"
      return [addPin(ready.map, state, middlePoint(spot.lines), spot.nameEn, word)]
    })
    return keepPins(pins.current, added)
  }, [ready, city, flooded, raining])

  // The underpass is what the story is about, so it is named before the storm too.
  const underpassOpen = !plannedBridge && !flooded.some((report) => report.spotId === PLANNED_BRIDGE_SPOT)
  useEffect(() => {
    const spot = city.spots.find((s) => s.id === PLANNED_BRIDGE_SPOT)
    if (!ready || !underpassOpen || !spot) return
    return keepPins(pins.current, [addPin(ready.map, "underpass", middlePoint(spot.lines), spot.nameEn)])
  }, [ready, city, underpassOpen])

  useEffect(() => {
    if (!ready) return
    const added = reports.map((report) => addPin(ready.map, "reported", report.at, report.place, "Reported"))
    if (draftAt) added.push(addPin(ready.map, "draft", draftAt, "New report"))
    return keepPins(pins.current, added)
  }, [ready, reports, draftAt])

  useEffect(() => {
    if (!ready || !onPick) return
    const { map, layer } = ready
    const canvas = map.getCanvas()
    const pick = (event: MapMouseEvent) => onPick(groundUnder(map, layer, event.point))
    // The arrow keys already move the map, so Enter takes the middle of it.
    const pickMiddle = (event: KeyboardEvent) => {
      const { clientWidth, clientHeight } = canvas
      if (event.key === "Enter") onPick(groundUnder(map, layer, { x: clientWidth / 2, y: clientHeight / 2 }))
    }
    map.on("click", pick)
    canvas.addEventListener("keydown", pickMiddle)
    canvas.style.cursor = "crosshair"
    return () => {
      map.off("click", pick)
      canvas.removeEventListener("keydown", pickMiddle)
      canvas.style.cursor = ""
    }
  }, [ready, onPick])

  return (
    <>
      <div ref={container} className="map" aria-label="Map of Kanpur roads" role="region" />
      <details className="legend" open={!startsOnPhone}>
        <summary>Map key</summary>
        <ul aria-label="Map key">
          {playing && (
            <>
              <li>
                <span className="swatch closed" /> Closed road
              </li>
              <li>
                <span className="swatch slowed" /> Slowed road
              </li>
              <li>
                <span className="swatch water" /> Water: a reported place, not how far it spread
              </li>
            </>
          )}
          {plannedBridge && (
            <li>
              <span className="swatch planned" /> Planned bridge, roughly where it would stand
            </li>
          )}
          <li>
            <span className="swatch traffic" /> Trips {playing ? "the flood sends" : "this flood would send"} another way
          </li>
          <li>
            <span className="swatch home" />
            <span>
              <span className="detail">Homes: one light for every </span>
              {city.homes.peoplePerLight} people
            </span>
          </li>
          <li>
            <span className="swatch rail" /> Railway and bridges. They and the buildings are drawn taller than they are
          </li>
          {playing && (
            <li>
              <span className="swatch hill" />
              <span>
                Raised ground: minutes the flood adds to trips from homes there.{" "}
                <span className="detail">
                  Each line is 1 minute, each thick line 5, and it stops at {MAX_MINUTES}.{" "}
                </span>
                It is not land height.
              </span>
            </li>
          )}
        </ul>
      </details>
    </>
  )
}

/**
 * MapLibre's compass only lays the map flat with north up. A second click then did nothing, and
 * there was no plain way back to the 3D view. Now each click switches between the two.
 */
function letCompassSwitchViews(map: Map, tilted: typeof DRY_VIEW): (() => void) | undefined {
  const compass = map.getContainer().querySelector<HTMLButtonElement>(".maplibregl-ctrl-compass")
  if (!compass) return
  let flat = false
  const setFlat = (value: boolean) => {
    flat = value
    compass.classList.toggle("flat", flat)
    compass.title = flat ? "Show the map in 3D" : "Show the map from above"
    compass.setAttribute("aria-label", compass.title)
  }
  const readView = () => setFlat(map.getPitch() < 1 && Math.abs(map.getBearing()) < 1)
  const switchView = (event: MouseEvent) => {
    event.stopImmediatePropagation() // MapLibre's own click would lay the map flat again
    const next = !flat
    map.easeTo(next ? { pitch: 0, bearing: 0 } : tilted)
    // Set last, because starting a move ends the one before it, and that reads the view halfway.
    setFlat(next)
  }
  readView()
  map.on("moveend", readView)
  compass.addEventListener("click", switchView, { capture: true })
  return () => {
    map.off("moveend", readView)
    compass.removeEventListener("click", switchView, { capture: true })
  }
}

function addPin(map: Map, kind: LabelKind, at: [number, number], name: string, state?: string): Pin {
  const { className, rank, post, phonePost } = LABELS[kind]
  const start: PointLike = [0, 0]
  const marker = new Marker({ element: label(className, name, state), anchor: "bottom", offset: start })
  return {
    marker: marker.setLngLat(toLngLat(...at)).addTo(map),
    at,
    rank,
    offset: [0, 0],
    post: window.innerWidth <= PHONE_WIDTH ? phonePost : post,
    shown: "",
  }
}

/** Moves the labels to their places on the drawn ground and keeps them from covering each other. */
function placeLabels(map: Map, pins: Pin[]): void {
  const plates = pins.map((pin) => {
    const { x, y } = map.project(pin.marker.getLngLat())
    const plate = pin.marker.getElement().firstElementChild as HTMLElement
    const [width, height] = [plate.offsetWidth, plate.offsetHeight]
    return { x: x + pin.offset[0], y: y + pin.offset[1], width, height, post: pin.post, rank: pin.rank }
  })
  const seen = plates.map((_, i) => i).filter((i) => plates[i].width > 0) // some kinds only show up close
  const posts = arrange(seen.map((i) => plates[i]))
  seen.forEach((i, place) => {
    const pin = pins[i]
    const shown = `${pin.offset},${posts[place]}`
    if (pin.shown === shown) return
    pin.shown = shown
    const { style } = pin.marker.getElement()
    style.setProperty("--post", `${posts[place] ?? pin.post}px`)
    pin.marker.setOpacity(posts[place] === null ? "0" : "1")
    pin.marker.setOffset(pin.offset)
  })
}

/**
 * The place whose drawn ground is under the pointer. MapLibre knows only the flat map, which is
 * hundreds of metres off where the ground is raised, so this steps towards the point that is drawn
 * there. It settles within a few steps because the hills are far wider than they are tall.
 */
function groundUnder(map: Map, layer: SceneLayer, pointer: { x: number; y: number }): [number, number] {
  let at: [number, number] = [0, 0]
  let [dx, dy] = [0, 0]
  for (let step = 0; step < 12; step++) {
    const { lng, lat } = map.unproject([pointer.x - dx, pointer.y - dy])
    at = toMetres(lng, lat)
    ;[dx, dy] = layer.offsetOnScreen(...at)
  }
  return at
}

/** Keeps these pins on the hills until the returned function takes them off the map. */
function keepPins(pins: Set<Pin>, added: Pin[]): () => void {
  added.forEach((pin) => pins.add(pin))
  return () =>
    added.forEach((pin) => {
      pins.delete(pin)
      pin.marker.remove()
    })
}

function label(className: string, name: string, state?: string): HTMLElement {
  const element = document.createElement("div")
  element.className = className
  const plate = document.createElement("span")
  if (state) {
    const word = document.createElement("strong")
    word.textContent = state
    plate.append(word, " ")
  }
  plate.append(name)
  element.append(plate)
  return element
}
