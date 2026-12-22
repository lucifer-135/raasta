import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, type IUniform } from "three"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { PALETTE } from "./style"

const HEIGHT_PX = 17
const STRIPE_PX = 7

const vertexShader = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec2 aLeft;
  attribute vec2 aCorner; // -1 to 1 across the road, 0 to 1 upwards
  uniform float uHalfWidth;
  uniform float uGrow;
  varying vec2 vCorner;
  varying float vAcross;
  void main() {
    vCorner = aCorner;
    vAcross = aCorner.x * uHalfWidth;
    vec2 at = position.xy + aLeft * aCorner.x * uHalfWidth * uPixel;
    gl_Position = place(vec3(at, groundHeight(position.xy) + aCorner.y * ${HEIGHT_PX.toFixed(1)} * uPixel * uGrow), 0.02);
  }
`

const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uRed;
  uniform vec3 uWhite;
  uniform vec3 uLamp;
  uniform float uTime;
  varying vec2 vCorner;
  varying float vAcross;
  void main() {
    float up = vCorner.y * ${HEIGHT_PX.toFixed(1)};
    vec3 colour = uWhite * 0.55;
    float lamp = length(vec2(abs(vAcross) - abs(vAcross / vCorner.x) * 0.72, up - 14.6));
    if (lamp < 2.2) {
      // Two warning lamps that take turns.
      float on = 0.45 + 0.55 * step(0.5, fract(uTime * 0.9 + step(0.0, vCorner.x) * 0.5));
      colour = mix(uLamp, vec3(1.0), 0.35) * on;
    } else if (up > 5.5 && up < 12.5) {
      float stripe = abs(fract((vAcross + up) / ${(2 * STRIPE_PX).toFixed(1)}) - 0.5) * 2.0;
      colour = mix(uRed, uWhite, smoothstep(0.42, 0.58, stripe));
    } else if (up > 12.5 || abs(abs(vCorner.x) - 0.72) > 0.07) discard;
    gl_FragColor = vec4(hazed(colour), 1.0);
  }
`

/** A striped barrier across the road at both ends of every closed stretch. */
export class Barriers {
  readonly mesh: Mesh
  private readonly geometry = new BufferGeometry()
  private readonly material: ShaderMaterial

  constructor(shared: SharedUniforms, grow: IUniform) {
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        uGrow: grow,
        uHalfWidth: { value: 1 },
        uRed: { value: drawnColour(PALETTE.closed) },
        uWhite: { value: drawnColour(PALETTE.paper) },
        uLamp: { value: drawnColour(PALETTE.slowed) },
      },
      vertexShader,
      fragmentShader,
      side: DoubleSide,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
  }

  /** `lines` are the closed stretches in scene metres. */
  setLines(lines: number[][]): void {
    this.geometry.dispose() // frees the buffers of the last storm
    const position: number[] = []
    const left: number[] = []
    const corner: number[] = []
    const index: number[] = []
    for (const line of lines) {
      for (const [x, y, nextX, nextY] of [line.slice(0, 4), [...line.slice(-2), ...line.slice(-4, -2)]]) {
        const length = Math.hypot(nextX - x, nextY - y) || 1
        const v = position.length / 3
        for (const [side, up] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          position.push(x, y, 0)
          left.push(-(nextY - y) / length, (nextX - x) / length)
          corner.push(side, up)
        }
        index.push(v, v + 1, v + 2, v, v + 2, v + 3)
      }
    }
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3))
    this.geometry.setAttribute("aLeft", new BufferAttribute(new Float32Array(left), 2))
    this.geometry.setAttribute("aCorner", new BufferAttribute(new Float32Array(corner), 2))
    this.geometry.setIndex(index)
  }

  setWidth(pixels: number): void {
    this.material.uniforms.uHalfWidth.value = pixels / 2
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
