import type { MapOptions } from "maplibre-gl"

// MapLibre 6 does not export its style types, so they are taken from the options it does export.
type StyleSpecification = Exclude<MapOptions["style"], string | undefined>

// The one source of the app's colours. The 3D scene reads them here and the page reads them as
// CSS variables (see applyPalette), so a change in one place changes both.
export const PALETTE = {
  ground: "#062630", // the city on a monsoon night
  haze: "#051d26", // what the distance fades into
  frame: "#051d26", // the page behind everything, the same as the haze so that the map has no edge
  panel: "#082833",
  raised: "#123b48", // buttons and fields
  line: "#1f4c5a",
  text: "#edf5f3",
  muted: "#a3c0c4",
  wall: "#0b2f3d", // buildings, before their lamps
  roof: "#1a4a5a",
  park: "#0c4434",
  leaf: "#1f7a4c",
  lamplit: "#8a5a2c", // small streets where many people live
  shadow: "#020f15",
  street: "#164a56",
  road: "#4f8f99",
  asphalt: "#1b333c", // main roads up close
  home: "#ffb35c", // lamps where people live
  water: "#1f8fb5", // the flood
  glint: "#d3f5ff", // sky on water, and rain
  river: "#2a9fc0",
  railBed: "#223f49",
  bank: "#4a4038", // the brick bank under a raised railway
  rail: "#a8bfc2",
  deck: "#f1f5f3",
  delayLow: "#175272", // ground that the flood slows a little
  delayHigh: "#a94fe0", // ground that it slows a lot
  contour: "#d9c6ff", // lines of equal delay, in the violet of the hills so that nobody takes them for roads
  traffic: "#ffd84a", // headlights
  trafficGlow: "#e8b400",
  headlight: "#fff0b8",
  closed: "#ff4a4a",
  slowed: "#ff9a3d",
  planned: "#5fe39a",
  paper: "#f5f6f1",
  ink: "#12292d",
  rule: "#cfd8d2", // thin lines on paper
  closedLight: "#ff8781", // the same red, light enough to read on the dark panel
  fixed: "#177a4c",
  closedText: "#b81d2a", // the map's red and orange, dark enough to read as text on paper
  slowedText: "#934600",
  focus: "#7fd6ff",
} as const

export function applyPalette(root: HTMLElement): void {
  for (const [name, colour] of Object.entries(PALETTE)) root.style.setProperty(`--${name}`, colour)
}

export const ATTRIBUTION = "© OpenStreetMap contributors, Google Open Buildings, WorldPop"

/** MapLibre only moves the camera and paints the background. SceneLayer draws the city in 3D. */
export const makeStyle = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "ground", type: "background", paint: { "background-color": PALETTE.haze } }],
})
