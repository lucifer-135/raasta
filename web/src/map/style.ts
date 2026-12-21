import type { MapOptions } from "maplibre-gl"

// MapLibre 6 does not export its style types, so they are taken from the options it does export.
type StyleSpecification = Exclude<MapOptions["style"], string | undefined>

// The one source of the app's colours. The 3D scene reads them here and the page reads them as
// CSS variables (see applyPalette), so a change in one place changes both.
export const PALETTE = {
  ground: "#072c35", // the city on a monsoon night
  haze: "#04222a", // what the distance fades into
  frame: "#04222a", // bar and border around the map
  street: "#1d6470",
  road: "#5b9ea6",
  home: "#ffb35c", // lamps where people live
  water: "#1f8fb5", // the flood
  glint: "#d3f5ff", // sky on water, and rain
  river: "#2a9fc0",
  railBed: "#4d6a6e",
  rail: "#dfeae6",
  deck: "#f1f5f3",
  delayLow: "#175272", // ground that the flood slows a little
  delayHigh: "#a94fe0", // ground that it slows a lot
  contour: "#cdf7ee",
  traffic: "#ffd84a", // headlights
  trafficGlow: "#e8b400",
  closed: "#ff4a4a",
  slowed: "#ff9a3d",
  planned: "#5fe39a",
  paper: "#f5f6f1",
  ink: "#12292d",
  rule: "#cfd8d2", // thin lines on paper
  closedText: "#b81d2a", // the map's red and orange, dark enough to read as text on paper
  slowedText: "#934600",
  action: "#0b5c66",
  focus: "#f2b705",
} as const

export function applyPalette(root: HTMLElement): void {
  for (const [name, colour] of Object.entries(PALETTE)) root.style.setProperty(`--${name}`, colour)
}

export const ATTRIBUTION = "© OpenStreetMap contributors. Population: WorldPop 2020"

/** MapLibre only moves the camera and paints the background. SceneLayer draws the city in 3D. */
export const makeStyle = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "ground", type: "background", paint: { "background-color": PALETTE.haze } }],
})
