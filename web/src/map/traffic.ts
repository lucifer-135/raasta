import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, type IUniform } from "three"
import { liftAt, type Deck } from "./bridges"
import { HEAD, type Trips } from "./cars"
import { drawnColour } from "./colour"
import { pathToScene } from "./geometry"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { PALETTE } from "./style"

export const POINTS_PER_TRIP = 32
// The export puts its points at the bends, so a straight stretch has none. The drawn line needs
// them everywhere, or it would cut through hills and miss the rise and fall of a bridge.
export const DRAWN_POINTS = 200
// Screen sizes, turned into metres for the current zoom each frame.
const HALF_WIDTH_PX = 1.5
const GLOW_PX = 3.8
const GAP_PX = 46
const SPEED_PX_PER_S = 42

/** Every trip as DRAWN_POINTS evenly spaced points in scene metres, one flat list ready to blend. */
export function tripsToScene(trips: number[][]): Float32Array {
  const points = new Float32Array(trips.length * DRAWN_POINTS * 2)
  trips.forEach((trip, t) => {
    if (trip.length !== POINTS_PER_TRIP * 2) {
      throw new Error(`Trip ${t} has ${trip.length / 2} points; the export always writes ${POINTS_PER_TRIP}.`)
    }
    points.set(evenPoints(pathToScene(trip)), t * DRAWN_POINTS * 2)
  })
  return points
}

function evenPoints(path: number[]): number[] {
  const along = [0]
  for (let i = 2; i < path.length; i += 2)
    along.push(along[along.length - 1] + Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]))
  const total = along[along.length - 1]
  const points: number[] = []
  let gap = 0
  for (let p = 0; p < DRAWN_POINTS; p++) {
    const wanted = (total * p) / (DRAWN_POINTS - 1)
    while (gap < along.length - 2 && along[gap + 1] < wanted) gap++
    const share = (wanted - along[gap]) / (along[gap + 1] - along[gap] || 1) // a cut-off home never moves
    const i = 2 * gap
    points.push(path[i] + (path[i + 2] - path[i]) * share, path[i + 1] + (path[i + 3] - path[i + 1]) * share)
  }
  return points
}

const vertexShader = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec2 aNormal;
  attribute vec2 aSide; // side, and where this trip's lights start
  attribute vec3 aTrip; // metres along the trip, lift on today's bridges, lift on the planned one
  uniform float uDeck;
  uniform float uPlanned;
  varying float vSide;
  varying float vAlong;
  void main() {
    float halfWidth = ${GLOW_PX.toFixed(1)};
    vSide = aSide.x * halfWidth;
    vAlong = aTrip.x / (${GAP_PX.toFixed(1)} * uPixel) + aSide.y;
    vec2 at = position.xy + aNormal * aSide.x * halfWidth * uPixel;
    float lift = max(aTrip.y, aTrip.z * uPlanned) * uDeck;
    gl_Position = place(vec3(at, groundHeight(position.xy) + lift), 0.016);
  }
`

// Each light has a bright head and a fading tail behind it, so the direction of travel can be
// read even when nothing moves. The faint line between lights keeps the whole route visible.
const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  uniform vec3 uGlow;
  uniform float uTravelled;
  varying float vSide;
  varying float vAlong;
  void main() {
    float behind = fract(vAlong - uTravelled);
    float light = behind < ${HEAD} ? pow(behind / ${HEAD}, 1.8) : 0.0;
    float from = abs(vSide);
    float core = 1.0 - smoothstep(${(HALF_WIDTH_PX - 0.6).toFixed(1)}, ${(HALF_WIDTH_PX + 0.7).toFixed(1)}, from);
    float halo = exp(-from * from / 5.0) * (1.0 - smoothstep(2.5, ${GLOW_PX.toFixed(1)}, from));
    // The glow is a deeper yellow than the light, so many streams on one road never wash out to white.
    vec3 colour = mix(uGlow, mix(uColour, vec3(1.0), smoothstep(0.7, 1.0, light) * 0.6), core);
    float strength = max(core * (0.14 + 0.86 * light), halo * light * 0.34);
    gl_FragColor = vec4(colour, strength * (1.0 - 0.6 * haze()));
  }
`

/** Trips drawn as streams of lights that follow the ground and climb the bridges. */
export class TrafficRibbons {
  readonly mesh: Mesh
  private readonly geometry = new BufferGeometry()
  private readonly material: ShaderMaterial
  /** The same trips point by point, for the cars that drive on them. */
  readonly trips: Trips
  private travelled = 0
  private readonly position: BufferAttribute
  private readonly normal: BufferAttribute
  private readonly trip: BufferAttribute

  constructor(
    readonly tripCount: number,
    private readonly decks: Deck[],
    private readonly planned: Deck,
    shared: SharedUniforms,
    deck: IUniform,
  ) {
    const vertices = tripCount * DRAWN_POINTS * 2
    this.position = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage)
    this.normal = new BufferAttribute(new Float32Array(vertices * 2), 2).setUsage(DynamicDrawUsage)
    this.trip = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage)
    // Spread the starting points, or the lights of all trips on one road would blink together.
    const start = (t: number) => (t * 0.618034) % 1
    const values = () => new Float32Array(tripCount * DRAWN_POINTS)
    this.trips = {
      count: tripCount,
      points: DRAWN_POINTS,
      at: new Float32Array(tripCount * DRAWN_POINTS * 2),
      along: values(),
      lift: values(),
      planned: values(),
      start,
    }
    const side = new Float32Array(vertices * 2)
    const index: number[] = []
    for (let t = 0; t < tripCount; t++) {
      for (let p = 0; p < DRAWN_POINTS; p++) {
        const v = (t * DRAWN_POINTS + p) * 2
        side.set([-1, start(t), 1, start(t)], 2 * v)
        if (p < DRAWN_POINTS - 1) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
      }
    }
    this.geometry.setAttribute("position", this.position)
    this.geometry.setAttribute("aNormal", this.normal)
    this.geometry.setAttribute("aSide", new BufferAttribute(side, 2))
    this.geometry.setAttribute("aTrip", this.trip)
    this.geometry.setIndex(index)
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        uColour: { value: drawnColour(PALETTE.traffic) },
        uGlow: { value: drawnColour(PALETTE.trafficGlow) },
        uTravelled: { value: 0 },
        uDeck: deck,
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7
  }

  /** Places the trips along the given centre lines (scene metres, DRAWN_POINTS per trip). */
  setPoints(points: Float32Array): void {
    const position = this.position.array as Float32Array
    const normal = this.normal.array as Float32Array
    const trip = this.trip.array as Float32Array
    for (let t = 0; t < this.tripCount; t++) {
      const line = points.subarray(t * DRAWN_POINTS * 2, (t + 1) * DRAWN_POINTS * 2)
      let distance = 0
      for (let p = 0; p < DRAWN_POINTS; p++) {
        const prev = Math.max(0, p - 1)
        const next = Math.min(DRAWN_POINTS - 1, p + 1)
        const [x, y] = [line[2 * p], line[2 * p + 1]]
        if (p > 0) distance += Math.hypot(x - line[2 * prev], y - line[2 * prev + 1])
        const dx = line[2 * next] - line[2 * prev]
        const dy = line[2 * next + 1] - line[2 * prev + 1]
        const length = Math.hypot(dx, dy) || 1 // a cut-off home has a trip of length 0
        const lift = liftAt(this.decks, x, y)
        const planned = liftAt([this.planned], x, y)
        const i = t * DRAWN_POINTS + p
        this.trips.at.set([x, y], 2 * i)
        this.trips.along[i] = distance
        this.trips.lift[i] = lift
        this.trips.planned[i] = planned
        for (let v = 2 * i, end = v + 2; v < end; v++) {
          position[3 * v] = x
          position[3 * v + 1] = y
          normal[2 * v] = -dy / length
          normal[2 * v + 1] = dx / length
          trip[3 * v] = distance
          trip[3 * v + 1] = lift
          trip[3 * v + 2] = planned
        }
      }
    }
    this.position.needsUpdate = true
    this.normal.needsUpdate = true
    this.trip.needsUpdate = true
  }

  /** Moves the lights at a fixed speed on screen. */
  setTime(seconds: number): void {
    this.travelled = (seconds * SPEED_PX_PER_S) / GAP_PX
    this.material.uniforms.uTravelled.value = this.travelled
  }

  /** The gap between two lights in metres, and how many gaps they have moved. */
  lights(metresPerPixel: number): { gap: number; travelled: number } {
    return { gap: GAP_PX * metresPerPixel, travelled: this.travelled }
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
