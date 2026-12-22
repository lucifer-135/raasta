import { DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector4, type IUniform } from "three"
import { drawnColour } from "./colour"
import type { ReliefShape } from "./hills"
import { PALETTE } from "./style"

const CELL_M = 20
/** How far outside the water the field still tells the distance to the shore, in metres. */
export const SHORE_M = 55
const DEEPEST_M = 255 - SHORE_M // one byte per cell

export type WaterShape = { cols: number; rows: number; west: number; south: number; cellM: number }

/**
 * For each cell the distance to the nearest shore in metres, plus SHORE_M: larger in the water,
 * smaller outside it. Read between cells it gives a smooth shore from a coarse grid. Outlines
 * are closed loops in scene metres.
 */
export function waterField(outlines: number[][], { cols, rows, west, south, cellM }: WaterShape): Uint8Array {
  const field = new Uint8Array(cols * rows)
  const cellAt = (metres: number, start: number, count: number) =>
    Math.min(count - 1, Math.max(0, Math.floor((metres - start) / cellM)))
  for (const outline of outlines) {
    const xs = outline.filter((_, i) => i % 2 === 0)
    const ys = outline.filter((_, i) => i % 2 === 1)
    const lastCol = cellAt(Math.max(...xs) + SHORE_M, west, cols)
    const lastRow = cellAt(Math.max(...ys) + SHORE_M, south, rows)
    for (let row = cellAt(Math.min(...ys) - SHORE_M, south, rows); row <= lastRow; row++) {
      for (let col = cellAt(Math.min(...xs) - SHORE_M, west, cols); col <= lastCol; col++) {
        const metres = metresInside(outline, west + (col + 0.5) * cellM, south + (row + 0.5) * cellM)
        const value = Math.round(Math.min(metres, DEEPEST_M) + SHORE_M)
        field[row * cols + col] = Math.max(field[row * cols + col], value)
      }
    }
  }
  return field
}

/** Distance from a point to the outline, negative when the point is outside it. */
function metresInside(outline: number[], x: number, y: number): number {
  // Runs for every cell and edge when a storm starts, so it builds no lists and takes one square root.
  let nearest = Infinity
  let inside = false
  for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
    const ax = outline[j]
    const ay = outline[j + 1]
    const dx = outline[i] - ax
    const dy = outline[i + 1] - ay
    const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    const offX = x - ax - along * dx
    const offY = y - ay - along * dy
    nearest = Math.min(nearest, offX * offX + offY * offY)
    // Counts the edges to the right of the point: an odd number means it is inside.
    if (ay > y !== ay + dy > y && x < ax + (dx * (y - ay)) / dy) inside = !inside
  }
  return Math.sqrt(nearest) * (inside ? 1 : -1)
}

/** The flood water as a texture that the ground reads, so the water lies on the hills without a gap. */
export class Water {
  readonly uniforms: Record<"uWater" | "uWaterBox" | "uFlood" | "uDeep" | "uGlint", IUniform>
  private readonly shape: WaterShape
  private readonly texture: DataTexture

  constructor({ west, south, stepX, stepY, cols, rows }: ReliefShape, flood: IUniform) {
    const [width, height] = [stepX * (cols - 1), stepY * (rows - 1)]
    this.shape = { cols: Math.ceil(width / CELL_M), rows: Math.ceil(height / CELL_M), west, south, cellM: CELL_M }
    const { cols: across, rows: up } = this.shape
    this.texture = new DataTexture(new Uint8Array(across * up), across, up, RedFormat, UnsignedByteType)
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.needsUpdate = true
    this.uniforms = {
      uWater: { value: this.texture },
      uWaterBox: { value: new Vector4(west, south, across * CELL_M, up * CELL_M) },
      uFlood: flood,
      uDeep: { value: drawnColour(PALETTE.water) },
      uGlint: { value: drawnColour(PALETTE.glint) },
    }
  }

  setOutlines(outlines: number[][]): void {
    ;(this.texture.image.data as Uint8Array).set(waterField(outlines, this.shape))
    this.texture.needsUpdate = true
  }

  dispose(): void {
    this.texture.dispose()
  }
}

export const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1130));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`

/** Fragment code: `flooded(colour, at)` returns the ground colour with the water over it. */
export const WATER_GLSL = /* glsl */ `
  uniform sampler2D uWater;
  uniform vec4 uWaterBox;
  uniform float uFlood; // 0 dry, 1 flooded
  uniform vec3 uDeep;
  uniform vec3 uGlint;
  uniform float uTime;
  uniform float uPixel;
  ${NOISE_GLSL}
  // The river lies dark under the clouds, with slow bands of moonlight and a pale line along the bank.
  vec3 river(vec3 colour, vec2 at, float shore, vec3 lamps) {
    vec2 p = at / max(uPixel, 1.5);
    float slow = noise(p * vec2(0.012, 0.03) + uTime * vec2(0.05, 0.03));
    float ripple = noise(p * vec2(0.16, 0.55) + uTime * vec2(0.25, 0.5)) * noise(p * vec2(0.23, 0.4) - uTime * vec2(0.3, 0.2));
    vec3 deep = colour * vec3(0.7, 0.95, 1.12) * mix(0.42, 0.27, smoothstep(0.0, 90.0, shore)) * (0.75 + 0.55 * slow);
    deep = mix(deep, uGlint, smoothstep(0.3, 0.8, ripple * (0.55 + 0.75 * slow)) * 0.34);
    deep = mix(deep, uGlint, (1.0 - smoothstep(0.6, 2.2, shore / uPixel)) * 0.28);
    // The lamps of the bank stretch towards the middle of the river.
    float streak = noise(vec2(at.x * 0.03 + at.y * 0.012, uTime * 0.6));
    return deep + lamps * 0.32 * exp(-max(shore, 0.0) / 28.0) * streak;
  }
  // A drop lands somewhere in each square of the water, and its ring widens and fades.
  float rings(vec2 p) {
    vec2 square = floor(p);
    float age = fract(uTime * 0.9 + hash(square) * 7.0);
    vec2 drop = 0.3 + 0.4 * vec2(hash(square + 3.1), hash(square + 8.7));
    float from = length(fract(p) - drop);
    return (1.0 - age) * (1.0 - smoothstep(0.0, 0.07, abs(from - age * 0.45)));
  }
  vec3 flooded(vec3 ground, vec2 at) {
    if (uFlood <= 0.0) return ground;
    float shore = texture2D(uWater, (at - uWaterBox.xy) / uWaterBox.zw).r * 255.0 - ${SHORE_M.toFixed(1)};
    // The water spreads out from the middle of each place. Small places fill last, but fully.
    shore -= (1.0 - uFlood) * 90.0;
    float wet = smoothstep(-0.5, 1.0, shore / uPixel);
    if (wet <= 0.0) return ground;
    vec2 p = at / uPixel; // waves keep their size on screen, like the lines do
    float swell = noise(p / 26.0 + uTime * vec2(0.22, 0.13)) + noise(p / 15.0 - uTime * vec2(0.17, 0.29));
    float ripple = noise(p * vec2(0.09, 0.32) + uTime * vec2(0.5, 1.1)) * noise(p * vec2(0.13, 0.24) - uTime * vec2(0.7, 0.4));
    vec3 colour = uDeep * (0.62 + 0.42 * swell);
    colour = mix(colour, uGlint, smoothstep(0.42, 0.72, ripple) * 0.75);
    colour = mix(colour, uGlint, max(rings(p / 19.0) * 0.5, rings(p / 12.0 + 5.3) * 0.32));
    float edge = 1.0 - smoothstep(0.0, 2.4, shore / uPixel);
    colour = mix(colour, uGlint, edge * 0.8);
    return mix(ground, colour, wet * (0.72 + 0.28 * edge));
  }
`
