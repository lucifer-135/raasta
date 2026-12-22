import { BufferAttribute, BufferGeometry, DoubleSide, Object3D, ShaderMaterial, Vector4, type IUniform } from "three"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { LAND_GLSL, type Land } from "./land"
import { PALETTE } from "./style"
import { disposeTiles, tiled } from "./tiles"
import { NOISE_GLSL } from "./water"

/**
 * A line in scene metres. `lift` says how far up a bridge each point is, 0 to 1, and `clear` where a
 * solid line stands clear of the ground.
 */
export type Line = { points: number[]; width?: number; lift?: number[]; clear?: boolean[] }

/** What a line looks like once the map is close enough to see it. From afar all of them are plain. */
const PATTERNS = { plain: 0, river: 1, road: 2, closed: 3, slowed: 4 }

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
  attribute vec4 aStyle; // side, width, lift, metres along the line
  uniform float uHalfWidth;
  uniform float uDeck;
  uniform float uRise;
  uniform float uBias;
  varying float vSide;
  varying float vHalf;
  varying float vAlong;
  varying vec2 vAt;
  varying float vLamps;
  void main() {
    vLamps = uLamplit > 0.0 ? land(position.xy).b : 0.0;
    vHalf = max(uHalfWidth * aStyle.y, 0.5);
    float halfWidth = vHalf + 0.7;
    vSide = aStyle.x * halfWidth;
    vAlong = aStyle.w / uPixel;
    vec2 at = position.xy + aNormal * aStyle.x * halfWidth * uPixel;
    vAt = at / uPixel;
    gl_Position = place(vec3(at, groundHeight(position.xy) + aStyle.z * uDeck * uRise), uBias);
  }
`

// The edge fades over the last pixel. Lines this thin otherwise break into steps when tilted.
const ribbonFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  uniform float uOpacity;
  uniform vec3 uGlint;
  uniform vec3 uAsphalt;
  uniform vec3 uPaint;
  uniform vec3 uDark;
  uniform float uTime;
  uniform float uPixel;
  uniform vec3 uLamp;
  varying float vSide;
  varying float vHalf; // half the width in pixels
  varying float vAlong; // pixels along the line
  varying vec2 vAt;
  varying float vLamps;
  ${NOISE_GLSL}
  void main() {
    vec3 colour = mix(uColour, uLamp, vLamps * 0.75);
    float across = abs(vSide) / vHalf;
    float thin = 1.0 / vHalf; // one pixel as a share of the width
    #if PATTERN == ${PATTERNS.river}
      float ripple = noise(vAt * vec2(0.05, 0.3) + uTime * vec2(0.3, 0.5)) * noise(vAt * vec2(0.09, 0.2) - uTime * vec2(0.4, 0.2));
      colour = mix(uColour * 0.9, uGlint, smoothstep(0.25, 0.65, ripple) * 0.6);
    #elif PATTERN == ${PATTERNS.road}
      // Asphalt with edge lines and a broken line in the middle, lit in pools by lamps along the road.
      float close = 1.0 - smoothstep(1.2, 2.8, uPixel);
      if (close > 0.0) {
        float metres = vAlong * uPixel;
        float pool = 0.5 + 0.5 * cos(metres * 0.1653);
        vec3 surface = uAsphalt * (0.85 + 0.9 * pool * pool);
        float sides = 1.0 - smoothstep(0.04, 0.04 + thin, abs(across - 0.86));
        float middle = (1.0 - smoothstep(0.03, 0.03 + thin, across)) * step(fract(metres / 10.0), 0.5);
        surface = mix(surface, uPaint, max(sides * 0.5, middle * 0.75) * (0.55 + 0.45 * pool));
        colour = mix(colour, surface, close);
      }
    #elif PATTERN == ${PATTERNS.closed}
      // The red and white of a barrier.
      float wide = 13.0;
      float at_stripe = (vAlong + vSide) / wide;
      float soft = clamp(fwidth(at_stripe), 0.04, 0.5);
      float stripe = smoothstep(0.25 - soft, 0.25 + soft, abs(fract(at_stripe) - 0.5));
      colour = mix(colour, mix(colour, uPaint, stripe), smoothstep(1.6, 3.0, vHalf) * step(across, 1.0 - 1.4 * thin));
    #elif PATTERN == ${PATTERNS.slowed}
      // Dark bars across the road, like the strips that slow cars down, with water running over them.
      float soft = clamp(fwidth(vAlong / 10.0), 0.05, 0.5);
      float bar = 1.0 - smoothstep(0.17 - soft, 0.17 + soft, abs(fract(vAlong / 10.0) - 0.5));
      float shown = smoothstep(1.7, 3.2, vHalf);
      colour = mix(colour, uDark, bar * 0.72 * shown);
      float wave = noise(vAt * vec2(0.09, 0.3) + uTime * vec2(0.5, 0.9)) * noise(vAt * vec2(0.13, 0.22) - uTime * vec2(0.6, 0.3));
      colour = mix(colour, uGlint, smoothstep(0.36, 0.7, wave) * 0.6 * shown);
    #endif
    float edge = 1.0 - smoothstep(max(vHalf - 0.5, 0.0), vHalf + 0.7, abs(vSide));
    gl_FragColor = vec4(hazed(colour), edge * uOpacity * (1.0 - 0.6 * haze()));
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
  pattern?: keyof typeof PATTERNS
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
      defines: { PATTERN: PATTERNS[style.pattern ?? "plain"] },
      uniforms: {
        ...shared,
        ...(style.lamplit?.uniforms ?? { uLand: { value: null }, uLandBox: { value: new Vector4() } }),
        uLamplit: { value: style.lamplit ? 1 : 0 },
        uLamp: { value: drawnColour(PALETTE.lamplit) },
        uColour: { value: drawnColour(style.colour) },
        uOpacity: { value: style.opacity ?? 1 },
        uGlint: { value: drawnColour(PALETTE.glint) },
        uAsphalt: { value: drawnColour(PALETTE.asphalt) },
        uPaint: { value: drawnColour(PALETTE.paper) },
        uDark: { value: drawnColour(PALETTE.ink) },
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
    const style = new Float32Array(points * 8)
    const index = new Uint32Array(Math.max(0, points - lines.length) * 6)
    let next = 0
    let along = 0
    eachPoint(lines, (at, x, y, left, line, i, last) => {
      along = i === 0 ? 0 : along + Math.hypot(x - line.points[2 * i - 2], y - line.points[2 * i - 1])
      for (const side of [0, 1]) {
        const v = 2 * at + side
        position.set([x, y, 0], 3 * v)
        normal.set(left, 2 * v)
        style.set([side === 0 ? -1 : 1, line.width ?? 1, line.lift?.[i] ?? 0, along], 4 * v)
      }
      if (last) return
      const v = 2 * at
      index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], next)
      next += 6
    })
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(position, 3))
    geometry.setAttribute("aNormal", new BufferAttribute(normal, 2))
    geometry.setAttribute("aStyle", new BufferAttribute(style, 4))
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
