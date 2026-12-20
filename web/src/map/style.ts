import type { Feature, FeatureCollection, LineString, MultiLineString } from "geojson"
import type { MapOptions } from "maplibre-gl"
import type { City, Spot } from "../data/types"
import { flatToLngLats } from "./geometry"

// MapLibre 6 does not export its style types, so they are taken from the options it does export.
type StyleSpecification = Exclude<MapOptions["style"], string | undefined>
type LineLayer = Extract<StyleSpecification["layers"][number], { type: "line" }>
type LineWidth = NonNullable<NonNullable<LineLayer["paint"]>["line-width"]>
type Lines = FeatureCollection<LineString | MultiLineString>

// The one source of the app's colours. The map reads them here and the page reads them as CSS
// variables (see applyPalette), so a change in one place changes both.
export const PALETTE = {
  silt: "#c9cec2", // ground: the grey-green of dried flood silt
  paper: "#f5f6f1",
  street: "#e3e6dd",
  casing: "#9aa196",
  ink: "#1e2a2b",
  river: "#7e9fa3",
  closed: "#c8202f",
  slowed: "#e07a10",
  slowedText: "#934600", // orange dark enough to read as text on paper
  traffic: "#1f4fbf", // the blue of Indian city direction signs
  hill: "#4b4f86",
  focus: "#f2b705",
} as const

export function applyPalette(root: HTMLElement): void {
  for (const [name, colour] of Object.entries(PALETTE)) root.style.setProperty(`--${name}`, colour)
}

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors"

const lines = (paths: number[][]): Feature<MultiLineString> => ({
  type: "Feature",
  properties: {},
  geometry: { type: "MultiLineString", coordinates: paths.map(flatToLngLats) },
})

export function floodedRoads(spots: Spot[], closedIds: Set<string>): Lines {
  return {
    type: "FeatureCollection",
    features: spots.map((spot) => ({
      ...lines(spot.lines),
      properties: { spotId: spot.id, state: closedIds.has(spot.id) ? "closed" : "slowed" },
    })),
  }
}

// Line widths grow with zoom; bigger roads start wider.
const byZoom = (base: number, top: number): LineWidth => ["interpolate", ["exponential", 1.5], ["zoom"], 11, base, 17, top]
const roadWidth = (scale: number): LineWidth => [
  "interpolate",
  ["exponential", 1.5],
  ["zoom"],
  11,
  ["*", scale, ["match", ["get", "cls"], ["motorway", "trunk"], 1.6, "primary", 1.3, "secondary", 1.1, 0.8]],
  17,
  ["*", scale * 9, ["match", ["get", "cls"], ["motorway", "trunk"], 1.6, "primary", 1.3, "secondary", 1.1, 0.8]],
]

export function makeStyle(city: City): StyleSpecification {
  const roads: Lines = {
    type: "FeatureCollection",
    features: city.roads.map((road) => ({
      type: "Feature",
      properties: { cls: road.cls },
      geometry: { type: "LineString", coordinates: flatToLngLats(road.path) },
    })),
  }
  const empty: Lines = { type: "FeatureCollection", features: [] }
  return {
    version: 8,
    sources: {
      river: { type: "geojson", data: lines(city.river) },
      streets: { type: "geojson", data: lines(city.streets), attribution: OSM_ATTRIBUTION },
      roads: { type: "geojson", data: roads },
      rail: { type: "geojson", data: lines(city.rail) },
      flooded: { type: "geojson", data: empty },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": PALETTE.silt } },
      {
        id: "river",
        type: "line",
        source: "river",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": PALETTE.river, "line-width": byZoom(3, 60) },
      },
      {
        id: "streets",
        type: "line",
        source: "streets",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": PALETTE.street, "line-width": byZoom(0.4, 6) },
      },
      {
        id: "road-casing",
        type: "line",
        source: "roads",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": PALETTE.casing, "line-width": roadWidth(1.6) },
      },
      {
        id: "roads",
        type: "line",
        source: "roads",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": PALETTE.paper, "line-width": roadWidth(1.1) },
      },
      // The flood story turns on where roads cross the railway, so it is the heaviest line on the
      // map. Each track is a light thread inside the dark band, so a double line reads as double.
      // Dashed breaks were tried and clash into a checkerboard where tracks run side by side.
      {
        id: "rail-band",
        type: "line",
        source: "rail",
        layout: { "line-join": "round" },
        paint: { "line-color": PALETTE.ink, "line-width": byZoom(2.5, 10) },
      },
      {
        id: "rail-track",
        type: "line",
        source: "rail",
        layout: { "line-join": "round" },
        paint: { "line-color": PALETTE.casing, "line-width": byZoom(0.5, 2) },
      },
      {
        id: "flooded",
        type: "line",
        source: "flooded",
        filter: ["==", ["get", "state"], "slowed"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": PALETTE.slowed, "line-width": byZoom(2.5, 16) },
      },
      {
        id: "closed",
        type: "line",
        source: "flooded",
        filter: ["==", ["get", "state"], "closed"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": PALETTE.closed, "line-width": byZoom(8, 32) },
      },
    ],
  }
}
