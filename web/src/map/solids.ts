import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  type IUniform,
} from "three"
import { boxes } from "./boxes"
import { RAMP_LIFT, type Pillar } from "./bridges"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { eachPoint, type Line } from "./ribbons"
import { PALETTE } from "./style"

const LOOKS = { rail: 0, deck: 1, planned: 2 }

const beamVertex = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec2 aNormal;
  attribute vec4 aStyle; // side, up, shade, lift
  attribute vec2 aAlong; // metres along the line, and whether it stands clear of the ground
  uniform float uHalfWidth;
  uniform float uTop;
  uniform float uBottom;
  uniform float uDeck;
  uniform float uRise;
  varying float vShade;
  varying float vSide;
  varying float vAlong;
  varying float vUp;
  void main() {
    vShade = aStyle.z;
    vSide = aStyle.x;
    vAlong = aAlong.x / uPixel;
    vec2 at = position.xy + aNormal * aStyle.x * uHalfWidth * uPixel;
    float ground = groundHeight(position.xy);
    float height = (mix(uBottom, uTop, aStyle.y) + position.z * aStyle.y) * uPixel + aStyle.w * uDeck * uRise;
    if (aStyle.y == 0.0 && aAlong.y < 0.5) height = 0.0;
    height = max(height, 0.0);
    vUp = height / uPixel;
    gl_Position = place(vec3(at, ground + height), 0.004);
  }
`

const beamFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  uniform vec3 uBed;
  uniform vec3 uBank;
  uniform vec3 uLamp;
  uniform float uHalfWidth;
  varying float vShade;
  varying float vSide;
  varying float vAlong;
  varying float vUp;
  void main() {
    vec3 colour = uColour;
    bool top = vShade > 0.99;
    float thin = 1.0 / max(uHalfWidth, 1.0);
    #if LOOK == ${LOOKS.rail}
      if (top) {
        // Two rails on a dark bed with sleepers across it. The sleepers blur into the bed when they get too fine.
        float fine = fwidth(vAlong / 5.0);
        float sleeper = smoothstep(0.55, 0.45, abs(fract(vAlong / 5.0) - 0.5) * 2.0) * (1.0 - smoothstep(0.25, 0.6, fine));
        float rail = smoothstep(0.34, 0.2, abs(abs(vSide) - 0.62));
        colour = mix(uBed, uColour * 0.55, sleeper * 0.7);
        colour = mix(colour, uColour, rail);
      } else if (vUp > 3.5) {
        // Where the railway stands on a bank, its sides are brick.
        float course = smoothstep(0.2, 0.0, abs(fract(vUp / 3.0) - 0.5));
        colour = uBank * (1.9 - 0.6 * course);
      }
    #else
      float edge = smoothstep(0.86 - thin, 0.86, abs(vSide));
      float joint = smoothstep(0.08, 0.02, abs(fract(vAlong / 13.0) - 0.5)) * (1.0 - smoothstep(0.1, 0.3, fwidth(vAlong / 13.0)));
      #if LOOK == ${LOOKS.deck}
        // A concrete deck: a dark road between two pale parapets, with a lamp every few steps.
        colour = top ? mix(uBed, uColour, edge) : uColour * (0.8 - 0.3 * joint);
        float lamp = smoothstep(0.1, 0.02, abs(fract(vAlong / 26.0) - 0.5)) * edge;
        colour = top ? mix(colour, uLamp * 1.15, lamp) : colour;
      #else
        // A plan and not yet a bridge: green with the hatching of a drawing.
        float hatch = smoothstep(0.32, 0.2, abs(fract((vAlong + (top ? vSide * uHalfWidth : vUp)) / 7.0) - 0.5));
        hatch *= 1.0 - smoothstep(0.2, 0.5, fwidth(vAlong / 7.0));
        colour = uColour * mix(0.42, 0.85, hatch);
        if (top) colour = mix(colour, uColour * 1.12, edge);
      #endif
    #endif
    gl_FragColor = vec4(hazed(colour * vShade), 1.0);
  }
`

export type BeamStyle = {
  colour: string
  topPx: number
  bottomPx: number
  deck: IUniform
  rise?: IUniform
  look: keyof typeof LOOKS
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
    const alongs = new Float32Array(points * edges * 2)
    const index: number[] = []
    let along = 0
    // Tracks run side by side and cross. Tops at exactly the same height would flicker through each other.
    const spread = new Map(lines.map((line, i) => [line, style.look === "rail" ? (i * 0.618034) % 1 : 0]))
    eachPoint(lines, (at, x, y, left, line, i, last) => {
      along = i === 0 ? 0 : along + Math.hypot(x - line.points[2 * i - 2], y - line.points[2 * i - 1])
      FACES.forEach(([side, up, shade], edge) => {
        const v = at * edges + edge
        position.set([x, y, spread.get(line) ?? 0], 3 * v)
        normal.set(left, 2 * v)
        const lift = line.lift?.[i] ?? 0
        styles.set([side, up, shade, lift], 4 * v)
        // The ramps of a flyover are solid down to the ground. Only its middle stands clear of the railway.
        alongs.set([along, (line.clear?.[i] ?? lift >= RAMP_LIFT) ? 1 : 0], 2 * v)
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
    this.geometry.setAttribute("aAlong", new BufferAttribute(alongs, 2))
    this.geometry.setIndex(index)
    this.material = new ShaderMaterial({
      defines: { LOOK: LOOKS[style.look] },
      uniforms: {
        ...shared,
        uBed: { value: drawnColour(style.look === "rail" ? PALETTE.railBed : PALETTE.asphalt) },
        uBank: { value: drawnColour(PALETTE.bank) },
        uLamp: { value: drawnColour(PALETTE.headlight) },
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

const pillarVertex = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec4 aPillar; // place, direction of the road over it
  attribute float aLift;
  uniform float uDeck;
  uniform float uRise;
  uniform float uHalfWidth;
  uniform float uUnder; // from the top of the deck down to the top of the pillar, in pixels
  varying vec3 vFace;
  varying float vUp;
  void main() {
    vec2 ahead = aPillar.zw;
    vec2 left = vec2(-ahead.y, ahead.x);
    // The head of a pillar is wide enough for the deck, and its shaft is narrow.
    vec2 at = aPillar.xy + (ahead * position.x * 2.4 + left * position.y * uHalfWidth) * uPixel;
    vFace = vec3(ahead * normal.x + left * normal.y, normal.z);
    vUp = position.z;
    float tall = max(aLift * uDeck * uRise - uUnder * uPixel, 0.0);
    gl_Position = place(vec3(at, groundHeight(aPillar.xy) + position.z * tall), 0.002);
  }
`

const pillarFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  varying vec3 vFace;
  varying float vUp;
  void main() {
    float light = 0.34 + 0.4 * max(dot(vFace, normalize(vec3(-0.62, 0.42, 0.2))), 0.0);
    gl_FragColor = vec4(hazed(uColour * light * (0.65 + 0.35 * vUp)), 1.0);
  }
`

/** The pillars under the part of a bridge that stands clear of the ground. */
export class Pillars {
  readonly mesh: Mesh
  private readonly geometry = new InstancedBufferGeometry()
  private readonly material: ShaderMaterial

  constructor(
    pillars: Pillar[],
    shared: SharedUniforms,
    { colour, bottomPx, deck, rise }: Omit<BeamStyle, "look" | "topPx">,
  ) {
    const { position, normal, index } = boxes([
      { from: [-1, -0.42, 0], to: [1, 0.42, 0.78] },
      { from: [-1.1, -0.92, 0.78], to: [1.1, 0.92, 1] },
    ])
    this.geometry.setAttribute("position", position)
    this.geometry.setAttribute("normal", normal)
    this.geometry.setIndex(index)
    const places = Float32Array.from(pillars.flatMap(({ x, y, dx, dy }) => [x, y, dx, dy]))
    this.geometry.setAttribute("aPillar", new InstancedBufferAttribute(places, 4))
    this.geometry.setAttribute("aLift", new InstancedBufferAttribute(Float32Array.from(pillars, ({ lift }) => lift), 1))
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        uColour: { value: drawnColour(colour) },
        uHalfWidth: { value: 1 },
        uUnder: { value: -bottomPx },
        uDeck: deck,
        uRise: rise ?? { value: 1 },
      },
      vertexShader: pillarVertex,
      fragmentShader: pillarFragment,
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
    float alpha = (pow(1.0 - vUp, 2.2) * 0.5 + foot * 0.45) * uGrow * (1.0 - 0.5 * haze());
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
