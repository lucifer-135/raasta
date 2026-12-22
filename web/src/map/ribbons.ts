import { BufferAttribute, BufferGeometry, DoubleSide, Object3D, ShaderMaterial, Vector4, type IUniform } from "three"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { LAND_GLSL, type Land } from "./land"
import { PALETTE } from "./style"
import { disposeTiles, tiled } from "./tiles"
import { NOISE_GLSL } from "./water"

/** A line in scene metres. `lift` says how far up a bridge each point is, 0 to 1. */
export type Line = { points: number[]; width?: number; lift?: number[] }

const count = (lines: Line[]) => lines.reduce((sum, line) => sum + line.points.length / 2, 0)

/** Calls back with every point and the direction to its left, averaged where the line bends. */
export function eachPoint(
  lines: Line[],
  visit: (index: number, x: number, y: number, left: [number, number], line: Line, i: number, last: boolean) => void,
): void {
  let index = 0
  for (const line of lines) {
    const p = line.points
    const n = p.length / 2
    for (let i = 0; i < n; i++) {
      const prev = Math.max(0, i - 1)
      const next = Math.min(n - 1, i + 1)
      const dx = p[2 * next] - p[2 * prev]
      const dy = p[2 * next + 1] - p[2 * prev + 1]
      const length = Math.hypot(dx, dy) || 1
      visit(index++, p[2 * i], p[2 * i + 1], [-dy / length, dx / length], line, i, i === n - 1)
    }
  }
}

const ribbonVertex = /* glsl */ `
  ${GROUND_GLSL}
  ${LAND_GLSL}
  uniform float uLamplit;
  attribute vec2 aNormal;
  attribute vec3 aStyle; // side, width, lift
  uniform float uHalfWidth;
  uniform float uDeck;
  uniform float uRise;
  uniform float uBias;
  varying float vSide;
  varying vec2 vAt;
  varying float vLamps;
  void main() {
    vLamps = uLamplit > 0.0 ? land(position.xy).b : 0.0;
    float halfWidth = max(uHalfWidth * aStyle.y, 0.5) + 0.7;
    vSide = aStyle.x * halfWidth;
    vec2 at = position.xy + aNormal * aStyle.x * halfWidth * uPixel;
    vAt = at / uPixel;
    gl_Position = place(vec3(at, groundHeight(position.xy) + aStyle.z * uDeck * uRise), uBias);
  }
`

// The edge fades over the last pixel. Lines this thin otherwise break into steps when tilted.
const ribbonFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  uniform float uHalfWidth;
  uniform float uOpacity;
  uniform vec3 uGlint;
  uniform float uFlows;
  uniform float uTime;
  uniform vec3 uLamp;
  varying float vSide;
  varying vec2 vAt;
  varying float vLamps;
  ${NOISE_GLSL}
  void main() {
    vec3 colour = mix(uColour, uLamp, vLamps * 0.75);
    if (uFlows > 0.0) {
      float ripple = noise(vAt * vec2(0.05, 0.3) + uTime * vec2(0.3, 0.5)) * noise(vAt * vec2(0.09, 0.2) - uTime * vec2(0.4, 0.2));
      colour = mix(uColour * 0.9, uGlint, smoothstep(0.25, 0.65, ripple) * 0.6);
    }
    float edge = 1.0 - smoothstep(max(uHalfWidth - 0.5, 0.0), max(uHalfWidth, 0.5) + 0.7, abs(vSide));
    gl_FragColor = vec4(hazed(colour), edge * uOpacity * (1.0 - 0.6 * vHaze));
  }
`

export type RibbonStyle = {
  colour: string
  opacity?: number
  /** Clip-space pull towards the camera; larger numbers draw over smaller ones. */
  bias?: number
  rise?: IUniform
  deck: IUniform
  /** Colours the line by the street light the picture of the ground gives there. */
  lamplit?: Land
  /** Draws moonlight on moving water. */
  flows?: boolean
}

/** Lines of a fixed width on screen, lying on the ground or on a bridge deck. */
export class Ribbons {
  readonly mesh = new Object3D()
  private readonly material: ShaderMaterial

  constructor(
    lines: Line[],
    shared: SharedUniforms,
    style: RibbonStyle,
    private readonly renderOrder: number,
  ) {
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        ...(style.lamplit?.uniforms ?? { uLand: { value: null }, uLandBox: { value: new Vector4() } }),
        uLamplit: { value: style.lamplit ? 1 : 0 },
        uLamp: { value: drawnColour(PALETTE.lamplit) },
        uColour: { value: drawnColour(style.colour) },
        uOpacity: { value: style.opacity ?? 1 },
        uGlint: { value: drawnColour(PALETTE.glint) },
        uFlows: { value: style.flows ? 1 : 0 },
        uHalfWidth: { value: 1 },
        uBias: { value: style.bias ?? 0.01 },
        uDeck: style.deck,
        uRise: style.rise ?? { value: 1 },
      },
      vertexShader: ribbonVertex,
      fragmentShader: ribbonFragment,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    })
    this.setLines(lines)
  }

  setLines(lines: Line[]): void {
    const points = count(lines)
    const position = new Float32Array(points * 6)
    const normal = new Float32Array(points * 4)
    const style = new Float32Array(points * 6)
    const index = new Uint32Array(Math.max(0, points - lines.length) * 6)
    let next = 0
    eachPoint(lines, (at, x, y, left, line, i, last) => {
      for (const side of [0, 1]) {
        const v = 2 * at + side
        position.set([x, y, 0], 3 * v)
        normal.set(left, 2 * v)
        style.set([side === 0 ? -1 : 1, line.width ?? 1, line.lift?.[i] ?? 0], 3 * v)
      }
      if (last) return
      const v = 2 * at
      index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], next)
      next += 6
    })
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(position, 3))
    geometry.setAttribute("aNormal", new BufferAttribute(normal, 2))
    geometry.setAttribute("aStyle", new BufferAttribute(style, 3))
    geometry.setIndex(new BufferAttribute(index, 1))
    disposeTiles(this.mesh)
    for (const tile of tiled(geometry, this.material, this.renderOrder)) this.mesh.add(tile)
  }

  setWidth(pixels: number): void {
    this.material.uniforms.uHalfWidth.value = pixels / 2
  }

  dispose(): void {
    disposeTiles(this.mesh)
    this.material.dispose()
  }
}
