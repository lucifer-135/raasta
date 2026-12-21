import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  FloatType,
  NearestFilter,
  Object3D,
  RedFormat,
  ShaderMaterial,
  Vector2,
  Vector4,
  type IUniform,
} from "three"
import type { City } from "../data/types"
import { drawnColour } from "./colour"
import { toScene } from "./geometry"
import { PALETTE } from "./style"
import { disposeTiles, tiled } from "./tiles"
import { WATER_GLSL, type Water } from "./water"

/** Ground height for each minute that the flood adds to trips from homes in a cell. */
export const METRES_PER_MINUTE = 125
/**
 * The model counts a home cut off by the flood as a 180-minute trip. Without a cap a few such
 * cells would tower out of view over the real delays around them. The map key states the cap.
 */
export const MAX_MINUTES = 15

type Grid = City["grid"]

export function hillHeights(delay: number[], grid: Grid): Float32Array {
  const cells = grid.cols * grid.rows
  if (delay.length !== cells) throw new Error(`The grid has ${cells} cells but the delay list has ${delay.length}.`)
  // Delay arrives in tenths of a minute, the unit the export uses to keep files small.
  return Float32Array.from(delay, (tenths) => Math.min(tenths / 10, MAX_MINUTES) * METRES_PER_MINUTE)
}

const SMOOTH_PASSES = 2

/**
 * Evens out the grid so it can be drawn as ground. A cell with no homes has no delay to report
 * and arrives as 0, which would cut a pit into the hill around it, so it takes the average of
 * its neighbours instead. Where most neighbours are 0 too, the ground stays low.
 */
export function smoothDelay(values: ArrayLike<number>, grid: Grid): Float32Array {
  const { cols, rows } = grid
  let from = Float32Array.from(values)
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const to = new Float32Array(from.length)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0
        let known = 0
        let total = 0
        for (let row = Math.max(0, r - 1); row <= Math.min(rows - 1, r + 1); row++) {
          for (let col = Math.max(0, c - 1); col <= Math.min(cols - 1, c + 1); col++) {
            const weight = (row === r ? 2 : 1) * (col === c ? 2 : 1)
            const value = from[row * cols + col]
            total += weight
            if (value === 0) continue
            known += weight
            sum += weight * value
          }
        }
        if (known > 0) to[r * cols + c] = (sum / known) * Math.min(1, (2 * known) / total)
      }
    }
    from = to
  }
  return from
}

// The drawn ground has this many points per grid cell, and this many extra cells around the study
// area in which it slopes down to nothing instead of ending in a cliff.
const REFINE = 3
const MARGIN_CELLS = 6

/** The drawn ground: a grid of points in scene metres. */
export type ReliefShape = { cols: number; rows: number; west: number; south: number; stepX: number; stepY: number }

export function reliefShape(grid: Grid): ReliefShape {
  const cols = (grid.cols + 2 * MARGIN_CELLS) * REFINE
  const rows = (grid.rows + 2 * MARGIN_CELLS) * REFINE
  const margin = MARGIN_CELLS * grid.cellM
  const [west, south] = toScene(grid.west - margin, grid.south - margin)
  const [east, north] = toScene(
    grid.west + grid.cols * grid.cellM + margin,
    grid.south + grid.rows * grid.cellM + margin,
  )
  return { cols, rows, west, south, stepX: (east - west) / (cols - 1), stepY: (north - south) / (rows - 1) }
}

/** The height of every point of the drawn ground, in metres. */
export function reliefHeights(delay: number[], grid: Grid): Float32Array {
  const coarse = smoothDelay(hillHeights(delay, grid), grid)
  const { cols, rows } = reliefShape(grid)
  const cell = (c: number, r: number) => {
    const inC = Math.min(grid.cols - 1, Math.max(0, c))
    const inR = Math.min(grid.rows - 1, Math.max(0, r))
    const outside = Math.hypot(c - inC, r - inR)
    return coarse[inR * grid.cols + inC] * Math.max(0, 1 - outside / (MARGIN_CELLS - 1))
  }
  // A cubic B-spline: smooth slopes, and never higher or lower than the cells it runs through.
  const weights = (t: number) => [
    (1 - t) ** 3 / 6,
    (3 * t ** 3 - 6 * t ** 2 + 4) / 6,
    (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6,
    t ** 3 / 6,
  ]
  const heights = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    const y = (r / (rows - 1)) * (grid.rows + 2 * MARGIN_CELLS) - MARGIN_CELLS - 0.5
    const wy = weights(y - Math.floor(y))
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * (grid.cols + 2 * MARGIN_CELLS) - MARGIN_CELLS - 0.5
      const wx = weights(x - Math.floor(x))
      let height = 0
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) height += wy[j] * wx[i] * cell(Math.floor(x) + i - 1, Math.floor(y) + j - 1)
      heights[r * cols + c] = height
    }
  }
  return heights
}

/** Height of the drawn ground at a point in scene metres. The shaders' groundHeight does the same. */
export function heightAt(heights: Float32Array, shape: ReliefShape, x: number, y: number): number {
  const gx = (x - shape.west) / shape.stepX
  const gy = (y - shape.south) / shape.stepY
  if (gx < 0 || gy < 0 || gx > shape.cols - 1 || gy > shape.rows - 1) return 0
  const c = Math.min(shape.cols - 2, Math.floor(gx))
  const r = Math.min(shape.rows - 2, Math.floor(gy))
  const at = (col: number, row: number) => heights[row * shape.cols + col]
  const [tx, ty] = [gx - c, gy - r]
  return (
    (at(c, r) * (1 - tx) + at(c + 1, r) * tx) * (1 - ty) + (at(c, r + 1) * (1 - tx) + at(c + 1, r + 1) * tx) * ty
  )
}

/** Uniforms that every material of the scene shares, so one change reaches all of them. */
export type SharedUniforms = Record<
  "uHeights" | "uShape" | "uSize" | "uRelief" | "uPixel" | "uCentreW" | "uHaze" | "uPlanned" | "uTime" | "uDpr" | "uView",
  IUniform
>

export function sharedUniforms(shape: ReliefShape): SharedUniforms {
  const texture = new DataTexture(new Float32Array(shape.cols * shape.rows), shape.cols, shape.rows, RedFormat, FloatType)
  texture.minFilter = texture.magFilter = NearestFilter
  texture.needsUpdate = true
  return {
    uHeights: { value: texture },
    uShape: { value: new Vector4(shape.west, shape.south, shape.stepX, shape.stepY) },
    uSize: { value: new Vector2(shape.cols, shape.rows) },
    uRelief: { value: 1 },
    uPixel: { value: 1 },
    uCentreW: { value: 1 },
    uHaze: { value: drawnColour(PALETTE.haze) },
    uPlanned: { value: 0 },
    uTime: { value: 0 },
    uDpr: { value: 1 },
    uView: { value: new Vector2(1, 1) },
  }
}

/** Vertex code that lays anything on the ground, whatever its shape is at that moment. */
export const GROUND_GLSL = /* glsl */ `
  uniform highp sampler2D uHeights;
  uniform vec4 uShape;
  uniform vec2 uSize;
  uniform float uRelief; // hills shrink as the map zooms in, so the camera never ends up inside one
  uniform float uPixel; // ground metres covered by one screen pixel
  uniform float uCentreW;
  varying float vHaze;
  float groundHeight(vec2 at) {
    vec2 g = (at - uShape.xy) / uShape.zw;
    if (g.x < 0.0 || g.y < 0.0 || g.x > uSize.x - 1.0 || g.y > uSize.y - 1.0) return 0.0;
    ivec2 c = ivec2(min(floor(g), uSize - 2.0));
    vec2 t = g - vec2(c);
    float south = mix(texelFetch(uHeights, c, 0).r, texelFetch(uHeights, c + ivec2(1, 0), 0).r, t.x);
    float north = mix(texelFetch(uHeights, c + ivec2(0, 1), 0).r, texelFetch(uHeights, c + ivec2(1, 1), 0).r, t.x);
    return mix(south, north, t.y) * uRelief;
  }
  // bias pulls a line slightly towards the camera, so it is not lost in the ground it lies on.
  vec4 place(vec3 at, float bias) {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
    vHaze = smoothstep(1.15, 2.6, clip.w / uCentreW);
    clip.z -= bias * clip.w;
    return clip;
  }
`

export const HAZE_GLSL = /* glsl */ `
  uniform vec3 uHaze;
  varying float vHaze;
  vec3 hazed(vec3 colour) { return mix(colour, uHaze, vHaze * 0.85); }
`

const vertexShader = /* glsl */ `
  ${GROUND_GLSL}
  varying float vMinutes;
  varying vec3 vNormal;
  varying vec2 vAt;
  float raw(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), ivec2(uSize) - 1), 0).r; }
  void main() {
    ivec2 c = ivec2(position.xy);
    float height = raw(c);
    vMinutes = height / ${METRES_PER_MINUTE.toFixed(1)};
    float east = raw(c + ivec2(1, 0)) - raw(c - ivec2(1, 0));
    float north = raw(c + ivec2(0, 1)) - raw(c - ivec2(0, 1));
    vNormal = normalize(vec3(-east / (2.0 * uShape.z), -north / (2.0 * uShape.w), 1.0));
    vAt = uShape.xy + position.xy * uShape.zw;
    gl_Position = place(vec3(vAt, height * uRelief), 0.0);
  }
`

// Each thin line is one more minute and each thick line is five, which gives the hills a scale.
const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  ${WATER_GLSL}
  uniform vec3 uGround;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec3 uContour;
  varying float vMinutes;
  varying vec3 vNormal;
  varying vec2 vAt;
  float line(float value, float pixels) {
    float distance = abs(fract(value - 0.5) - 0.5) / max(fwidth(value), 1e-5);
    return 1.0 - smoothstep(pixels * 0.5, pixels * 0.5 + 1.0, distance);
  }
  void main() {
    vec3 normal = normalize(vNormal);
    float light = 0.28 + 1.05 * max(dot(normal, normalize(vec3(-0.62, 0.42, 0.66))), 0.0);
    vec3 colour = mix(uGround, uLow, smoothstep(0.1, 2.0, vMinutes));
    colour = mix(colour, uHigh, smoothstep(2.0, 11.0, vMinutes));
    colour *= mix(1.0, light, smoothstep(0.0, 0.5, vMinutes));
    float rising = smoothstep(0.5, 0.9, vMinutes);
    float contour = max(line(vMinutes, 0.6) * 0.45, line(vMinutes / 5.0, 2.2) * step(2.5, vMinutes));
    colour = flooded(mix(colour, uContour, contour * rising), vAt);
    gl_FragColor = vec4(hazed(colour), 1.0);
  }
`

/** The ground of the whole scene. It is flat on a dry day and rises where the flood adds delay. */
export class DelayGround {
  readonly mesh = new Object3D()
  private readonly material: ShaderMaterial

  constructor(
    shape: ReliefShape,
    private readonly shared: SharedUniforms,
    water: Water,
  ) {
    const { cols, rows } = shape
    const position = new Float32Array(cols * rows * 3)
    for (let i = 0; i < cols * rows; i++) position.set([i % cols, Math.floor(i / cols), 0], 3 * i)
    const index: number[] = []
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c
        index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(position, 3))
    geometry.setIndex(index)
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        ...water.uniforms,
        uGround: { value: drawnColour(PALETTE.ground) },
        uLow: { value: drawnColour(PALETTE.delayLow) },
        uHigh: { value: drawnColour(PALETTE.delayHigh) },
        uContour: { value: drawnColour(PALETTE.contour) },
      },
      vertexShader,
      fragmentShader,
      side: DoubleSide,
    })
    const toScene = (col: number, row: number): [number, number] => [
      shape.west + col * shape.stepX,
      shape.south + row * shape.stepY,
    ]
    for (const tile of tiled(geometry, this.material, 0, toScene)) this.mesh.add(tile)
  }

  setHeights(heights: Float32Array): void {
    const texture = this.shared.uHeights.value as DataTexture
    ;(texture.image.data as Float32Array).set(heights)
    texture.needsUpdate = true
  }

  dispose(): void {
    disposeTiles(this.mesh)
    this.material.dispose()
    ;(this.shared.uHeights.value as DataTexture).dispose()
  }
}
