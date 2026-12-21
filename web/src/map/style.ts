import type { MapOptions } from "maplibre-gl"

// MapLibre 6 does not export its style types, so they are taken from the options it does export.
type StyleSpecification = Exclude<MapOptions["style"], string | undefined>

// The one source of the app's colours. The 3D scene reads them here and the page reads them as
// CSS variables (see applyPalette), so a change in one place changes both.
export const PALETTE = {
  ground: "#0b3f49", // the city on a monsoon night
  haze: "#072d35", // what the distance fades into
  frame: "#072d35", // bar and border around the map
  street: "#2c7f8b",
  road: "#6db4bb",
  river: "#2a9fc0",
  rail: "#dfeae6",
  deck: "#f1f5f3",
  delayLow: "#175272", // ground that the flood slows a little
  delayHigh: "#a94fe0", // ground that it slows a lot
  contour: "#cdf7ee",
  traffic: "#ffd84a", // headlights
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

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors"

/** MapLibre only moves the camera and paints the background. SceneLayer draws the city in 3D. */
export const makeStyle = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "ground", type: "background", paint: { "background-color": PALETTE.haze } }],
})
