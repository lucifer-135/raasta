import { Color, LinearSRGBColorSpace } from "three"

/**
 * A palette colour for our own shaders, with the channels as written. Three.js would otherwise
 * convert it to linear light, and nothing converts it back because MapLibre's canvas is drawn on
 * directly, so every colour would come out much darker than the map key shows it.
 */
export const drawnColour = (hex: string): Color => new Color().setStyle(hex, LinearSRGBColorSpace)
