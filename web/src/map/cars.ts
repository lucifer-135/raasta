import {
  AddEquation,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type IUniform,
} from "three"
import { boxes } from "./boxes"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { PALETTE } from "./style"

export const MOST_CARS = 2400
/** Place, direction, height on a bridge and a number that picks the colour. */
export const CAR_VALUES = 6
/** Where the bright head of a light sits between one light and the next. */
export const HEAD = 0.62
// Sizes on screen, like the lines. A car of real size would be a dot until the last zoom step.
const LENGTH_PX = 11
const WIDTH_PX = 5.2
const HEIGHT_PX = 4.6
const LANE_PX = 3.4
/** From further away the lights alone are clearer. */
export const CARS_FROM_M = 2.6

/** All trips, each with the same number of points: places, metres along the trip, and rise on bridges. */
export type Trips = {
  count: number
  points: number
  at: Float32Array
  along: Float32Array
  lift: Float32Array
  planned: Float32Array
  /** Where the lights of a trip start, as a share of the gap between two lights. */
  start(trip: number): number
}
type Lights = { gap: number; travelled: number; apart: number }
export type InView = { x: number; y: number; reach: number }

const nextInCell = new Int32Array(MOST_CARS)

/**
 * Puts a car at the head of every light in view and returns how many there are. Many trips share the big
 * roads, so a car is left out where another one already drives at the same place in the same direction.
 */
export function placeCars(
  trips: Trips,
  { gap, travelled, apart }: Lights,
  view: InView,
  rise: number,
  out: Float32Array,
): number {
  const { count: tripCount, points, at, along, lift, planned } = trips
  const firstInCell = new Map<number, number>()
  const cellOf = (col: number, row: number) => col * 1_000_003 + row
  let count = 0
  const taken = (x: number, y: number, dx: number, dy: number) => {
    const [col, row] = [Math.floor(x / apart), Math.floor(y / apart)]
    for (let c = col - 1; c <= col + 1; c++) {
      for (let r = row - 1; r <= row + 1; r++) {
        for (let car = firstInCell.get(cellOf(c, r)) ?? -1; car >= 0; car = nextInCell[car]) {
          const other = car * CAR_VALUES
          const far = Math.hypot(out[other] - x, out[other + 1] - y) > apart
          if (!far && out[other + 2] * dx + out[other + 3] * dy > 0.3) return true
        }
      }
    }
    return false
  }
  for (let t = 0; t < tripCount; t++) {
    const phase = HEAD + travelled - trips.start(t)
    for (let p = 0; p < points - 1; p++) {
      const i = t * points + p
      const [x, y] = [at[2 * i], at[2 * i + 1]]
      if (Math.abs(x - view.x) > view.reach || Math.abs(y - view.y) > view.reach) continue
      const from = along[i] / gap - phase
      const to = along[i + 1] / gap - phase
      const [stepX, stepY] = [at[2 * i + 2] - x, at[2 * i + 3] - y]
      const length = Math.hypot(stepX, stepY)
      for (let light = Math.ceil(from); light < to; light++) {
        const share = (light - from) / (to - from)
        const [carX, carY, dx, dy] = [x + stepX * share, y + stepY * share, stepX / length, stepY / length]
        if (taken(carX, carY, dx, dy)) continue
        const today = lift[i] + (lift[i + 1] - lift[i]) * share
        const later = (planned[i] + (planned[i + 1] - planned[i]) * share) * rise
        out.set([carX, carY, dx, dy, Math.max(today, later), (light * 0.618034 + t * 0.37) % 1], count * CAR_VALUES)
        const cell = cellOf(Math.floor(carX / apart), Math.floor(carY / apart))
        nextInCell[count] = firstInCell.get(cell) ?? -1
        firstInCell.set(cell, count)
        if (++count === MOST_CARS) return count
      }
    }
  }
  return count
}

const [BODY, CABIN, BEAM] = [0, 1, 2]

const vertexShader = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec4 aCar; // place, direction
  attribute vec2 aLook; // height on a bridge, colour
  attribute float aPart;
  uniform float uDeck;
  uniform float uGrown;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vFace;
  varying float vPart;
  varying float vSeed;
  void main() {
    vec2 ahead = aCar.zw;
    vec2 left = vec2(-ahead.y, ahead.x); // India drives on the left
    vec3 size = vec3(${LENGTH_PX.toFixed(1)}, ${WIDTH_PX.toFixed(1)}, ${HEIGHT_PX.toFixed(1)}) * uPixel * uGrown;
    vec2 middle = aCar.xy + left * ${LANE_PX.toFixed(1)} * uPixel;
    vec2 at = middle + ahead * position.x * size.x + left * position.y * size.y;
    vLocal = position;
    vNormal = normal;
    vFace = vec3(ahead * normal.x + left * normal.y, normal.z);
    vPart = aPart;
    vSeed = aLook.y;
    gl_Position = place(vec3(at, groundHeight(aCar.xy) + aLook.x * uDeck + position.z * size.z), 0.017);
  }
`

const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uHeadlight;
  uniform vec3 uTail;
  uniform vec3 uGlass;
  uniform float uGrown;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vFace;
  varying float vPart;
  varying float vSeed;
  vec3 paint() {
    if (vSeed < 0.34) return vec3(0.86, 0.9, 0.9);
    if (vSeed < 0.52) return vec3(0.55, 0.62, 0.65);
    if (vSeed < 0.66) return vec3(0.74, 0.2, 0.16);
    if (vSeed < 0.86) return vec3(0.93, 0.74, 0.14); // a yellow and green auto rickshaw
    return vec3(0.16, 0.34, 0.5);
  }
  void main() {
    if (vPart > 1.5) {
      // Two beams on the road, added to what is there.
      float far = (vLocal.x - 0.5) / 2.6;
      float lamp = exp(-pow((abs(vLocal.y) - 0.32 - far * 0.18) / (0.16 + far * 0.4), 2.0));
      gl_FragColor = vec4(uHeadlight * lamp * pow(1.0 - far, 1.6) * 0.62 * uGrown * (1.0 - haze()), 0.0);
      return;
    }
    float light = 0.42 + 0.58 * max(dot(vFace, normalize(vec3(-0.62, 0.42, 0.66))), 0.0);
    vec3 colour = paint();
    if (vPart > 0.5 && vNormal.z < 0.5) colour = uGlass;
    if (vPart > 0.5 && vNormal.z > 0.5 && vSeed >= 0.66 && vSeed < 0.86) colour = vec3(0.12, 0.42, 0.24);
    colour *= light;
    float lamps = smoothstep(0.2, 0.26, abs(vLocal.y)) * step(0.28, vLocal.z) * step(vLocal.z, 0.56) * (1.0 - vPart);
    if (vNormal.x > 0.5) colour = mix(colour, uHeadlight * 1.1, lamps);
    if (vNormal.x < -0.5) colour = mix(colour, uTail, lamps);
    // From above the ends of the car still show which way it goes.
    if (vNormal.z > 0.5 && vPart < 0.5) {
      colour = mix(colour, uHeadlight, smoothstep(0.38, 0.5, vLocal.x) * smoothstep(0.12, 0.3, abs(vLocal.y)));
      colour = mix(colour, uTail, smoothstep(-0.4, -0.5, vLocal.x) * smoothstep(0.1, 0.25, abs(vLocal.y)));
    }
    gl_FragColor = vec4(hazed(colour), 1.0);
  }
`

/** A small car at the head of every light, when the map is close enough to see one. */
export class Cars {
  readonly mesh: Mesh
  private readonly geometry = new InstancedBufferGeometry()
  private readonly material: ShaderMaterial
  private readonly values = new Float32Array(MOST_CARS * CAR_VALUES)
  private readonly buffer = new InstancedInterleavedBuffer(this.values, CAR_VALUES).setUsage(DynamicDrawUsage)

  constructor(shared: SharedUniforms, deck: IUniform) {
    const { index, ...shape } = boxes([
      { from: [-0.5, -0.5, 0.12], to: [0.5, 0.5, 0.6], part: BODY },
      { from: [-0.34, -0.42, 0.6], to: [0.2, 0.42, 1], part: CABIN },
      { from: [0.5, -1.1, 0.04], to: [3.1, 1.1, 0.04], part: BEAM },
    ])
    for (const [name, attribute] of Object.entries(shape)) this.geometry.setAttribute(name, attribute)
    this.geometry.setIndex(index)
    this.geometry.setAttribute("aCar", new InterleavedBufferAttribute(this.buffer, 4, 0))
    this.geometry.setAttribute("aLook", new InterleavedBufferAttribute(this.buffer, 2, 4))
    this.geometry.instanceCount = 0
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        uDeck: deck,
        uGrown: { value: 1 },
        uHeadlight: { value: drawnColour(PALETTE.headlight) },
        uTail: { value: drawnColour(PALETTE.closed) },
        uGlass: { value: drawnColour(PALETTE.frame) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      // The colour arrives multiplied by its alpha, so one material can draw solid cars and add their beams.
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7.5
  }

  /** Moves the cars to the lights. `metresPerPixel` is the scale in the middle of the view. */
  update(trips: Trips, lights: Omit<Lights, "apart">, view: InView, rise: number, metresPerPixel: number): void {
    const grown = Math.min(1, (CARS_FROM_M - metresPerPixel) / 0.5)
    this.mesh.visible = grown > 0
    if (grown <= 0) return
    this.material.uniforms.uGrown.value = grown
    const apart = LENGTH_PX * 1.5 * metresPerPixel
    this.geometry.instanceCount = placeCars(trips, { ...lights, apart }, view, rise, this.values)
    this.buffer.needsUpdate = true
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
