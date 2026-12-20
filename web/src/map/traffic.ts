import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial } from "three"
import { toScene } from "./geometry"

export const POINTS_PER_TRIP = 32
// Screen sizes, turned into metres for the current zoom each frame.
const HALF_WIDTH_PX = 1.6
const DASH_PX = 16
const SPEED_PX_PER_S = 40

/** Every trip's points in scene metres, as one flat list ready to blend. */
export function tripsToScene(trips: number[][]): Float32Array {
  const points = new Float32Array(trips.length * POINTS_PER_TRIP * 2)
  trips.forEach((trip, t) => {
    if (trip.length !== POINTS_PER_TRIP * 2) {
      throw new Error(`Trip ${t} has ${trip.length / 2} points; the export always writes ${POINTS_PER_TRIP}.`)
    }
    for (let p = 0; p < POINTS_PER_TRIP; p++) {
      const [x, y] = toScene(trip[2 * p], trip[2 * p + 1])
      points[(t * POINTS_PER_TRIP + p) * 2] = x
      points[(t * POINTS_PER_TRIP + p) * 2 + 1] = y
    }
  })
  return points
}

const vertexShader = /* glsl */ `
  attribute vec2 aNormal;
  attribute float aSide;
  attribute float aAlong;
  uniform float uHalfWidth;
  varying float vAlong;
  void main() {
    vAlong = aAlong;
    vec3 p = position + vec3(aNormal * aSide * uHalfWidth, 0.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

// Dashes move towards the destination: the visible part of each period moves to larger distances.
const fragmentShader = /* glsl */ `
  uniform vec3 uColour;
  uniform float uDash;
  uniform float uTravelled;
  varying float vAlong;
  void main() {
    if (fract((vAlong - uTravelled) / uDash) > 0.6) discard;
    gl_FragColor = vec4(uColour, 0.92);
  }
`

/** The sample trips, drawn as flat ribbons with moving dashes. */
export class TrafficRibbons {
  readonly mesh: Mesh
  private readonly geometry = new BufferGeometry()
  private readonly material: ShaderMaterial
  private readonly position: BufferAttribute
  private readonly normal: BufferAttribute
  private readonly along: BufferAttribute

  constructor(
    readonly tripCount: number,
    colour: string,
  ) {
    const vertices = tripCount * POINTS_PER_TRIP * 2
    this.position = new BufferAttribute(new Float32Array(vertices * 3), 3)
    this.normal = new BufferAttribute(new Float32Array(vertices * 2), 2)
    this.along = new BufferAttribute(new Float32Array(vertices), 1)
    const side = new Float32Array(vertices).map((_, i) => (i % 2 === 0 ? -1 : 1))
    const index: number[] = []
    for (let t = 0; t < tripCount; t++) {
      for (let p = 0; p < POINTS_PER_TRIP - 1; p++) {
        const a = (t * POINTS_PER_TRIP + p) * 2
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    this.geometry.setAttribute("position", this.position)
    this.geometry.setAttribute("aNormal", this.normal)
    this.geometry.setAttribute("aSide", new BufferAttribute(side, 1))
    this.geometry.setAttribute("aAlong", this.along)
    this.geometry.setIndex(index)
    this.material = new ShaderMaterial({
      uniforms: {
        uColour: { value: new Color(colour) },
        uHalfWidth: { value: 10 },
        uDash: { value: 100 },
        uTravelled: { value: 0 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false // the camera is MapLibre's matrix, which three cannot cull against
    this.mesh.renderOrder = 2
  }

  /** Places the ribbons along the given centre lines (scene metres, POINTS_PER_TRIP per trip). */
  setPoints(points: Float32Array): void {
    const position = this.position.array as Float32Array
    const normal = this.normal.array as Float32Array
    const along = this.along.array as Float32Array
    for (let t = 0; t < this.tripCount; t++) {
      let distance = 0
      for (let p = 0; p < POINTS_PER_TRIP; p++) {
        const i = t * POINTS_PER_TRIP + p
        const prev = p === 0 ? i : i - 1
        const next = p === POINTS_PER_TRIP - 1 ? i : i + 1
        if (p > 0) distance += Math.hypot(points[2 * i] - points[2 * prev], points[2 * i + 1] - points[2 * prev + 1])
        const dx = points[2 * next] - points[2 * prev]
        const dy = points[2 * next + 1] - points[2 * prev + 1]
        const length = Math.hypot(dx, dy) || 1 // a cut-off home has a trip of length 0
        for (const v of [2 * i, 2 * i + 1]) {
          position[3 * v] = points[2 * i]
          position[3 * v + 1] = points[2 * i + 1]
          position[3 * v + 2] = 0
          normal[2 * v] = -dy / length
          normal[2 * v + 1] = dx / length
          along[v] = distance
        }
      }
    }
    this.position.needsUpdate = true
    this.normal.needsUpdate = true
    this.along.needsUpdate = true
  }

  /** Keeps ribbons a fixed width on screen and moves the dashes at a fixed screen speed. */
  setStyle(metresPerPixel: number, seconds: number): void {
    this.material.uniforms.uHalfWidth.value = HALF_WIDTH_PX * metresPerPixel
    this.material.uniforms.uDash.value = DASH_PX * metresPerPixel
    this.material.uniforms.uTravelled.value = seconds * SPEED_PX_PER_S * metresPerPixel
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
