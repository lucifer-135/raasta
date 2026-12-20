import { AttributionControl, Map, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import { useEffect, useRef, useState } from "react"
import type { City, Report, RunData } from "../data/types"
import { toLngLat } from "./geometry"
import { SceneLayer } from "./SceneLayer"
import { floodedRoads, makeStyle } from "./style"

// MapLibre looks for its worker beside its own module, but the bundle moves MapLibre into the
// app's file and leaves the worker behind. Without this the map never finishes loading.
setWorkerUrl(workerUrl)

// Between Govindnagar and Naya flyovers, so Juhi Khalwa and the three reported bridges start in view.
const START_CENTRE: [number, number] = [80.326, 26.451]
// Slowed spots are many; their labels appear only once the map is close enough to separate them.
const SLOWED_LABEL_ZOOM = 13.5
const STORM_PITCH = 50

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

type Props = { city: City; flooded: Report[]; run: RunData | null; runKey: string; tilted: boolean }

/**
 * Draws the city, the roads a storm closes or slows, and the Three.js traffic and delay ground.
 * Labels are HTML, so no font service is needed. `data-run` names the run on screen.
 */
export function MapView({ city, flooded, run, runKey, tilted }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState<{ map: Map; layer: SceneLayer } | null>(null)
  const shownStorm = useRef<string | null>(null)

  useEffect(() => {
    if (!container.current) return
    const created = new Map({
      container: container.current,
      style: makeStyle(city),
      center: START_CENTRE,
      zoom: 13.3,
      minZoom: 11,
      maxZoom: 17,
      maxBounds: [
        [80.17, 26.34],
        [80.47, 26.58],
      ],
      attributionControl: false,
    })
    created.addControl(new AttributionControl({ compact: false }), "bottom-right")
    created.addControl(new NavigationControl({ visualizePitch: true }), "top-right")
    const showSlowedLabels = () =>
      container.current?.classList.toggle("zoomed-in", created.getZoom() >= SLOWED_LABEL_ZOOM)
    created.on("zoom", showSlowedLabels)
    created.on("load", () => {
      const layer = new SceneLayer(city.grid, prefersReducedMotion())
      created.addLayer(layer, "flooded") // closures stay on top of the traffic
      showSlowedLabels()
      setReady({ map: created, layer })
    })
    for (const bridge of city.bridges.filter((b) => b.reported)) {
      new Marker({ element: label("bridge-label", bridge.name), anchor: "bottom", offset: [0, -8] })
        .setLngLat(toLngLat(...bridge.at))
        .addTo(created)
    }
    return () => {
      setReady(null)
      shownStorm.current = null
      created.remove()
    }
  }, [city])

  useEffect(() => {
    if (!ready || !run) return
    const storm = runKey.split("/")[0]
    // A new storm has different sample trips, so blending from the old ones would mean nothing.
    ready.layer.show(run, shownStorm.current !== storm)
    shownStorm.current = storm
    if (container.current) container.current.dataset.run = runKey
  }, [ready, run, runKey])

  useEffect(() => {
    if (!ready) return
    ready.map.easeTo({ pitch: tilted ? STORM_PITCH : 0, duration: prefersReducedMotion() ? 0 : 1200 })
  }, [ready, tilted])

  useEffect(() => {
    if (!ready) return
    const spots = flooded.flatMap((report) => city.spots.filter((spot) => spot.id === report.spotId))
    const closedIds = new Set(flooded.filter((r) => r.closed).map((r) => r.spotId))
    ready.map.getSource<GeoJSONSource>("flooded")?.setData(floodedRoads(spots, closedIds))
    const markers = spots.map((spot) => {
      const state = closedIds.has(spot.id) ? "closed" : "slowed"
      const element = label(`spot-label ${state}`, spot.nameEn, state === "closed" ? "Closed" : "Slowed")
      element.dataset.spot = spot.id
      return new Marker({ element, anchor: "left", offset: [10, 0] })
        .setLngLat(labelPoint(spot.lines))
        .addTo(ready.map)
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [ready, city, flooded])

  return (
    <>
      <div ref={container} className="map" aria-label="Map of Kanpur roads" role="region" />
      <ul className="legend" aria-label="Map key">
        <li>
          <span className="swatch closed" /> Closed road
        </li>
        <li>
          <span className="swatch slowed" /> Slowed road
        </li>
        <li>
          <span className="swatch traffic" /> Sample trips, moving towards where they are going
        </li>
        <li>
          <span className="swatch hill" /> Raised ground: minutes the flood adds to trips from homes there. It is not
          land height.
        </li>
      </ul>
    </>
  )
}

function label(className: string, name: string, state?: string): HTMLElement {
  const element = document.createElement("div")
  element.className = className
  if (state) {
    const word = document.createElement("strong")
    word.textContent = state
    element.append(word, " ")
  }
  element.append(name)
  return element
}

/** The middle point of the spot's longest flooded road. */
function labelPoint(paths: number[][]): [number, number] {
  const longest = paths.reduce((a, b) => (b.length > a.length ? b : a))
  const middle = Math.floor(longest.length / 4) * 2
  return toLngLat(longest[middle], longest[middle + 1])
}
