import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, type IUniform } from "three"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { eachPoint, type Line } from "./ribbons"
import { PALETTE } from "./style"

const RAMP_LIFT = "0.6"

const beamVertex = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec2 aNormal;
  attribute vec4 aStyle; // side, up, shade, lift
  attribute float aAlong;
  uniform float uHalfWidth;
  uniform float uTop;
  uniform float uBottom;
  uniform float uDeck;
  uniform float uRise;
  varying float vShade;
  varying float vSide;
  varying float vAlong;
  void main() {
    vShade = aStyle.z;
    vSide = aStyle.x;
    vAlong = aAlong / uPixel;
    vec2 at = position.xy + aNormal * aStyle.x * uHalfWidth * uPixel;
    float ground = groundHeight(position.xy);
    float height = (mix(uBottom, uTop, aStyle.y) + position.z * aStyle.y) * uPixel + aStyle.w * uDeck * uRise;
    // The ramps of a flyover are solid down to the ground. Only its middle stands clear of the railway.
    if (aStyle.y == 0.0 && aStyle.w < ${RAMP_LIFT}) height = 0.0;
    gl_Position = place(vec3(at, ground + max(height, 0.0)), 0.004);
  }
`

const beamFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  uniform vec3 uBed;
  uniform float uSleepers;
  varying float vShade;
  varying float vSide;
  varying float vAlong;
  void main() {
    vec3 colour = uColour;
    if (uSleepers > 0.0 && vShade == 1.0) {
      // Two rails on a dark bed with sleepers across it. The sleepers blur into the bed when they get too fine.
      float fine = fwidth(vAlong / 5.0);
      float sleeper = smoothstep(0.55, 0.45, abs(fract(vAlong / 5.0) - 0.5) * 2.0) * (1.0 - smoothstep(0.25, 0.6, fine));
      float rail = smoothstep(0.34, 0.2, abs(abs(vSide) - 0.62));
      colour = mix(uBed, uColour * 0.55, sleeper * 0.7);
      colour = mix(colour, uColour, rail);
    }
    gl_FragColor = vec4(hazed(colour * vShade), 1.0);
  }
`

export type BeamStyle = {
  colour: string
  topPx: number
  bottomPx: number
  deck: IUniform
  rise?: IUniform
  sleepers?: boolean
}

// Left face, top, right face: side, height and shade of the two edges of each.
const FACES = [
  [-1, 0, 0.42],
  [-1, 1, 0.42],
  [-1, 1, 1],
  [1, 1, 1],
  [1, 1, 0.62],
  [1, 0, 0.62],
] as const

/** Solid bars along lines: the railway, and the decks that carry roads over it. */
export class Beams {
  readonly mesh: Mesh
  private readonly geometry = new BufferGeometry()
  private readonly material: ShaderMaterial

  constructor(lines: Line[], shared: SharedUniforms, style: BeamStyle) {
    const points = lines.reduce((sum, line) => sum + line.points.length / 2, 0)
    const edges = FACES.length
    const position = new Float32Array(points * edges * 3)
    const normal = new Float32Array(points * edges * 2)
    const styles = new Float32Array(points * edges * 4)
    const alongs = new Float32Array(points * edges)
    const index: number[] = []
    let along = 0
    // Tracks run side by side and cross. Tops at exactly the same height would flicker through each other.
    const spread = new Map(lines.map((line, i) => [line, style.sleepers ? (i * 0.618034) % 1 : 0]))
    eachPoint(lines, (at, x, y, left, line, i, last) => {
      along = i === 0 ? 0 : along + Math.hypot(x - line.points[2 * i - 2], y - line.points[2 * i - 1])
      FACES.forEach(([side, up, shade], edge) => {
        const v = at * edges + edge
        position.set([x, y, spread.get(line) ?? 0], 3 * v)
        normal.set(left, 2 * v)
        styles.set([side, up, shade, line.lift?.[i] ?? 0], 4 * v)
        alongs[v] = along
      })
      if (last) return
      for (const edge of [0, 2, 4]) {
        const v = at * edges + edge
        index.push(v, v + 1, v + edges, v + 1, v + edges + 1, v + edges)
      }
    })
    this.geometry.setAttribute("position", new BufferAttribute(position, 3))
    this.geometry.setAttribute("aNormal", new BufferAttribute(normal, 2))
    this.geometry.setAttribute("aStyle", new BufferAttribute(styles, 4))
    this.geometry.setAttribute("aAlong", new BufferAttribute(alongs, 1))
    this.geometry.setIndex(index)
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        uBed: { value: drawnColour(PALETTE.railBed) },
        uSleepers: { value: style.sleepers ? 1 : 0 },
        uColour: { value: drawnColour(style.colour) },
        uHalfWidth: { value: 1 },
        uTop: { value: style.topPx },
        uBottom: { value: style.bottomPx },
        uDeck: style.deck,
        uRise: style.rise ?? { value: 1 },
      },
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      side: DoubleSide,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  setWidth(pixels: number): void {
    this.material.uniforms.uHalfWidth.value = pixels / 2
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}

const curtainVertex = /* glsl */ `
  ${GROUND_GLSL}
  attribute float aUp;
  attribute float aTall;
  attribute vec3 aColour;
  uniform float uGrow;
  varying float vUp;
  varying vec3 vColour;
  void main() {
    vUp = aUp;
    vColour = aColour;
    gl_Position = place(vec3(position.xy, groundHeight(position.xy) + aUp * aTall * uPixel * uGrow), 0.01);
  }
`

const curtainFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform float uGrow;
  varying float vUp;
  varying vec3 vColour;
  void main() {
    // Bright where it leaves the ground, then a thin veil that does not hide the city behind it.
    float foot = 1.0 - smoothstep(0.0, 0.05, vUp);
    float alpha = (pow(1.0 - vUp, 2.2) * 0.5 + foot * 0.45) * uGrow * (1.0 - 0.5 * vHaze);
    gl_FragColor = vec4(mix(vColour, vec3(1.0), foot * 0.35), alpha);
  }
`

export type Curtain = { outline: number[]; tallPx: number; colour: string }

/** Light rising from the outline of each flooded place, so it can be found behind a hill. */
export class FloodCurtains {
  readonly mesh: Mesh
  private readonly geometry = new BufferGeometry()
  private readonly material: ShaderMaterial

  constructor(shared: SharedUniforms, grow: IUniform) {
    this.material = new ShaderMaterial({
      uniforms: { ...shared, uGrow: grow },
      vertexShader: curtainVertex,
      fragmentShader: curtainFragment,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
  }

  setCurtains(curtains: Curtain[]): void {
    const position: number[] = []
    const up: number[] = []
    const tall: number[] = []
    const colours: number[] = []
    const index: number[] = []
    for (const { outline, tallPx, colour } of curtains) {
      const { r, g, b } = drawnColour(colour)
      for (let i = 0; i < outline.length; i += 2) {
        const v = position.length / 3
        for (const top of [0, 1]) {
          position.push(outline[i], outline[i + 1], 0)
          up.push(top)
          tall.push(tallPx)
          colours.push(r, g, b)
        }
        if (i + 2 < outline.length) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
      }
    }
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3))
    this.geometry.setAttribute("aUp", new BufferAttribute(new Float32Array(up), 1))
    this.geometry.setAttribute("aTall", new BufferAttribute(new Float32Array(tall), 1))
    this.geometry.setAttribute("aColour", new BufferAttribute(new Float32Array(colours), 3))
    this.geometry.setIndex(index)
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
